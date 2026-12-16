import type {
  CubeState,
  CubeFlipGame,
  FaceId,
  FlipDirection,
  FlipResult,
  MergeResult,
  PromotionResult,
} from '../simulation/gameState'
import { exposedColorOf } from '../simulation/gameState'
import {
  DivineSoundscape,
  dubChordNameAt,
  stackArpeggioLevelAtIndex,
  stackArpeggioToneAt,
} from '../audio/soundscape'
import type { KeyId, ScaleId } from '../audio/soundscape'
import type { InputAction } from '../input/InputController'
import { GameView } from '../render/GameView'
import type {
  CubeViewCallbacks,
  PendingMergeAnimation,
  ToppleAnimationResult,
} from '../render/CubeView'
import { Hud } from '../ui/Hud'

export class GameController {
  private readonly simulation: CubeFlipGame
  private readonly view: GameView
  private readonly soundscape: DivineSoundscape
  private readonly hud?: Hud
  private selectedCubeId: number | null = null
  private inputLocked = false
  private queuedSpawnCubeId: number | null = null
  private spawnRevealReady = false
  private readonly pendingCascadeCubeIds = new Set<number>()

  constructor(
    simulation: CubeFlipGame,
    view: GameView,
    soundscape: DivineSoundscape,
    hud?: Hud,
  ) {
    this.simulation = simulation
    this.view = view
    this.soundscape = soundscape
    this.hud = hud
    const callbacks: CubeViewCallbacks = {
      onRollComplete: (cubeId, pendingMerge) => this.handleRollComplete(cubeId, pendingMerge),
      onToppleComplete: (result) => this.handleToppleComplete(result),
      onStackAnimationsComplete: () => this.resolvePendingCascades(),
      onSpawnRiseComplete: (cubeId, pendingMerge) => this.handleSpawnRiseComplete(cubeId, pendingMerge),
      onPromotionComplete: (promotion) => this.handlePromotionComplete(promotion),
    }
    this.view.setAnimationCallbacks(callbacks)
    this.hud?.setScaleHandler((scaleId) => this.setScale(scaleId))
    this.hud?.setKeyHandler((keyId) => this.setKey(keyId))
    this.hud?.setNoteVisibilityHandler((visible) => this.view.setNoteFeedbackEnabled(visible))
  }

  initialize(): void {
    this.view.sync(this.simulation.cubes, true)
    this.syncStackDrones()
  }

  get isInputBlocked(): boolean {
    return this.inputLocked || this.view.isInputBlocked
  }

  handle(action: InputAction): void {
    if (action.type === 'select') {
      if (this.isInputBlocked) return
      this.selectCube(action.cubeId)
      return
    }
    if (action.type === 'move') {
      this.flipSelected(action.direction)
      return
    }
    if (action.type === 'rotate-camera') {
      if (this.isInputBlocked) return
      this.view.rotateCamera(action.step)
      return
    }
    this.view.setZoom(action.zoom)
  }

  revealSpawn(id: number): void {
    this.queuedSpawnCubeId = id
    this.spawnRevealReady = true
    this.update()
  }

  removeCleared(ids: number[]): void {
    this.view.refreshCubes(ids, this.simulation.cubes)
    this.syncStackDrones()
  }

  update(): void {
    if (!this.spawnRevealReady || this.queuedSpawnCubeId === null || !this.view.canRevealSpawn) return
    const cubeId = this.queuedSpawnCubeId
    const cube = this.simulation.cubes[cubeId]
    this.queuedSpawnCubeId = null
    this.spawnRevealReady = false
    if (!cube?.active) return

    this.view.beginSpawn(cubeId)
    this.soundscape.playRise(cube.row, cube.column, exposedColorOf(cube))
    const merge = this.simulation.resolveSpawnMatch(cubeId)
    if (merge) {
      this.inputLocked = true
      this.view.setPendingMerge(cubeId, this.pendingMergeFrom(merge))
      this.view.flashMatches(merge.cubeId, merge.matchingCubeIds)
    } else {
      this.inputLocked = false
    }
    this.view.sync(this.simulation.cubes)
    this.syncStackDrones()
  }

  reset(): void {
    this.simulation.reset()
    this.selectedCubeId = null
    this.inputLocked = false
    this.queuedSpawnCubeId = null
    this.spawnRevealReady = false
    this.pendingCascadeCubeIds.clear()
    this.view.rebuild(this.simulation.cubes)
    this.syncStackDrones()
  }

  setScale(scaleId: ScaleId): void {
    this.soundscape.setScale(scaleId)
    this.hud?.setScale(scaleId)
  }

  setKey(keyId: KeyId): void {
    this.soundscape.setKey(keyId)
    this.hud?.setKey(keyId)
  }

  private selectCube(cubeId: number): void {
    const cube = this.simulation.cubes[cubeId]
    if (!cube?.active) return
    this.selectedCubeId = cubeId
    this.view.selectCube(cubeId)
  }

  private flipSelected(direction: FlipDirection): void {
    if (this.selectedCubeId === null || this.isInputBlocked) return
    if (this.simulation.gameOver) {
      return
    }
    const sourceCube = this.simulation.cubes[this.selectedCubeId]
    if (!sourceCube?.active) return
    const sourceTile = { row: sourceCube.row, column: sourceCube.column }
    const sourceColor = exposedColorOf(sourceCube)
    const result = this.simulation.flip(this.selectedCubeId, direction)
    if (!result.moved) {
      return
    }

    this.view.sync(this.simulation.cubes)
    this.inputLocked = true
    this.queuedSpawnCubeId = result.spawnedCubeId ?? null
    this.spawnRevealReady = false
    if (result.action === 'topple') {
      const destinations = result.toppleLandings.map(({ row, column, targetCubeId }) => {
        const landedCube = this.simulation.cubes[targetCubeId]
        return { row, column, color: landedCube ? exposedColorOf(landedCube) : sourceColor }
      })
      if (result.pivotDirection && result.stackHeight === 1) {
        this.soundscape.playMove(sourceTile, destinations[0]!, sourceColor)
      } else {
        this.soundscape.playTopple(sourceTile, destinations, sourceColor)
      }
      this.view.beginTopple(result)
      return
    }

    const movedCube = this.simulation.cubes[this.selectedCubeId]
    if (movedCube) {
      if ((movedCube.size ?? 1) > 1 && !result.promotion) {
        this.soundscape.playDubStab(movedCube.row, movedCube.column, exposedColorOf(movedCube))
      } else {
        this.soundscape.playMove(sourceTile, { row: movedCube.row, column: movedCube.column }, sourceColor)
      }
    }
    this.view.beginRoll(
      this.selectedCubeId,
      direction,
      result.matchingCubeIds.length > 0 ? this.pendingMergeFrom(result) : null,
      result.promotion
        ? { row: result.promotion.preSnapRow, column: result.promotion.preSnapColumn }
        : undefined,
    )
    if (result.matchingCubeIds.length > 0) {
      this.view.flashMatches(result.cubeId, result.matchingCubeIds)
    }
  }

  private handleRollComplete(cubeId: number, pendingMerge: PendingMergeAnimation | null): void {
    if (pendingMerge) this.startMerge(cubeId, pendingMerge)
    else this.inputLocked = false
    if (this.queuedSpawnCubeId !== null) this.spawnRevealReady = true
  }

  private handleToppleComplete(result: ToppleAnimationResult): void {
    const landedCubeIds = [...new Set([
      ...result.toppleLandings.map((landing) => landing.targetCubeId),
      ...result.displacedCubeIds,
    ])]
    this.view.refreshCubes(landedCubeIds, this.simulation.cubes)
    const ignoredCubeIds = this.queuedSpawnCubeId === null ? [] : [this.queuedSpawnCubeId]
    const merges = this.simulation.resolveToppleMatches(
      result.toppleLandings,
      ignoredCubeIds,
      [result.sourceCubeId],
    )
    this.view.sync(this.simulation.cubes)
    this.syncStackDrones()
    for (const merge of merges) {
      this.view.flashMatches(merge.cubeId, merge.matchingCubeIds)
      this.startMerge(merge.cubeId, this.pendingMergeFrom(merge))
    }
    if (merges.length === 0) this.inputLocked = false
    this.spawnRevealReady = true
  }

  private handleSpawnRiseComplete(cubeId: number, pendingMerge: PendingMergeAnimation | null): void {
    if (pendingMerge) this.startMerge(cubeId, pendingMerge)
    else this.inputLocked = false
  }

  private startMerge(cubeId: number, pendingMerge: PendingMergeAnimation): void {
    this.inputLocked = true
    this.pendingCascadeCubeIds.add(cubeId)
    for (const id of pendingMerge.matchingCubeIds) this.pendingCascadeCubeIds.add(id)
    this.view.sync(this.simulation.cubes)
    if (pendingMerge.promotion) {
      const cube = this.simulation.cubes[cubeId]
      if (cube) {
        const color = exposedColorOf(cube)
        const consumedLayerCount = Math.min(8, pendingMerge.promotion.sourceHeight)
        const promotionNotes = Array.from({ length: consumedLayerCount }, (_, index) => {
          const level = stackArpeggioLevelAtIndex(0, consumedLayerCount, index, 'down')
          return {
            name: stackArpeggioToneAt(cube.row, cube.column, level).name,
            color,
          }
        })
        this.view.showPromotionNotes(cubeId, promotionNotes)
        this.soundscape.playStackArpeggio(
          cube.row,
          cube.column,
          0,
          consumedLayerCount,
          Array<FaceId>(consumedLayerCount).fill(color),
          'down',
        )
        // The eighth arpeggio note lands at roughly 1.34 seconds, matching the
        // visual assembly; let the dub stab resolve the completed promotion.
        this.soundscape.playPromotion(cube.row, cube.column, color, 1.45)
      }
      this.view.beginPromotion(pendingMerge.promotion, pendingMerge.matchingBands)
      this.syncStackDrones()
      return
    }
    const start = this.view.beginStackMerge(cubeId, pendingMerge.matchingBands, pendingMerge.stackHeight, pendingMerge.points)
    const cube = this.simulation.cubes[cubeId]
    if (cube) {
      const layerColors = this.cubeLayerColors(cube)
      const colors = layerColors.slice(
        start.existingHeight,
        start.existingHeight + start.sourceLayerCount,
      )
      const anchorLevel = Math.max(0, start.existingHeight - 1)
      this.view.showStackNotes(
        cubeId,
        [
          {
            name: stackArpeggioToneAt(cube.row, cube.column, anchorLevel).name,
            color: layerColors[anchorLevel] ?? cube.faces.top,
            level: anchorLevel,
            delay: 0,
          },
          ...colors.map((color, index) => {
            const level = stackArpeggioLevelAtIndex(
              start.existingHeight,
              start.sourceLayerCount,
              index,
              'up',
            )
            return {
              name: stackArpeggioToneAt(cube.row, cube.column, level).name,
              color,
              level,
              delay: 0.13 + index * 0.13,
            }
          }),
        ],
      )
      this.soundscape.playStackArpeggio(
        cube.row,
        cube.column,
        start.existingHeight,
        start.sourceLayerCount,
        colors,
        'up',
        layerColors[anchorLevel] ?? cube.faces.top,
      )
    }
    this.syncStackDrones()
  }

  private resolvePendingCascades(): void {
    if (this.pendingCascadeCubeIds.size === 0) return
    const seedCubeIds = [...this.pendingCascadeCubeIds]
    this.pendingCascadeCubeIds.clear()
    const ignoredCubeIds = this.queuedSpawnCubeId === null ? [] : [this.queuedSpawnCubeId]
    const merges = this.simulation.resolveCascadeMatches(seedCubeIds, ignoredCubeIds)
    if (merges.length === 0) {
      this.inputLocked = false
      return
    }
    this.view.sync(this.simulation.cubes)
    for (const merge of merges) {
      this.view.flashMatches(merge.cubeId, merge.matchingCubeIds)
      this.startMerge(merge.cubeId, this.pendingMergeFrom(merge))
    }
  }

  private handlePromotionComplete(promotion: PromotionResult): void {
    this.view.sync(this.simulation.cubes)
    this.syncStackDrones()
    const cube = this.simulation.cubes[promotion.cubeId]
    if (cube?.active) {
      this.view.showPromotionChord(
        promotion.cubeId,
        dubChordNameAt(cube.row, cube.column),
        exposedColorOf(cube),
      )
    }
    this.pendingCascadeCubeIds.add(promotion.cubeId)
    for (const cubeId of promotion.displacedCubeIds) this.pendingCascadeCubeIds.add(cubeId)
    this.resolvePendingCascades()
  }

  private syncStackDrones(): void {
    this.soundscape.setDroneStacks(
      this.simulation.cubes
        .filter((cube) => cube.active && cube.height > 1)
        .map((cube) => ({
          id: cube.id,
          row: cube.row,
          column: cube.column,
          height: cube.height,
          colors: this.cubeLayerColors(cube),
        })),
    )
    this.soundscape.setDubCubes(
      this.simulation.cubes
        .filter((cube) => cube.active && (cube.size ?? 1) > 1)
        .map((cube) => ({
          id: cube.id,
          row: cube.row,
          column: cube.column,
          color: exposedColorOf(cube),
        })),
    )
  }

  private pendingMergeFrom(result: FlipResult | MergeResult): PendingMergeAnimation {
    return {
      points: result.points,
      matchingCubeIds: result.matchingCubeIds,
      matchingBands: result.matchingBands,
      stackHeight: result.stackHeight,
      ...(result.promotion ? { promotion: result.promotion } : {}),
    }
  }

  private cubeLayerColors(cube: CubeState): FaceId[] {
    return [cube.faces.top, ...cube.stackLayers.map((layer) => layer.faces.top)]
  }
}
