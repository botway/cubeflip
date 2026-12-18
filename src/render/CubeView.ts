import { LandingEffects } from './LandingEffects'
import * as THREE from 'three'
import type {
  CubeState,
  FaceId,
  FlipDirection,
  FlipResult,
  MatchBand,
  PromotionResult,
  ToppleLanding,
} from '../simulation/gameState'
import { cubeSize, exposedColorOf } from '../simulation/gameState'
import { BoardView } from './BoardView'
import { gravityMotion } from './GravityMotion'
import { CUBE_SIZE, LAYER_SPACING, FACE_STYLES, FLIP_ANGLE } from './theme'

export interface PendingMergeAnimation {
  points: number
  matchingCubeIds: number[]
  matchingBands: MatchBand[]
  stackHeight: number
  promotion?: PromotionResult
}

export interface ToppleAnimationResult {
  sourceCubeId: number
  toppleLandings: ToppleLanding[]
  anchoredCubeIds: number[]
  spilled: boolean
  displacedCubeIds: number[]
}

export interface CubeViewCallbacks {
  onRollComplete: (cubeId: number, pendingMerge: PendingMergeAnimation | null) => void
  onToppleComplete: (result: ToppleAnimationResult) => void
  onStackAnimationsComplete: () => void
  onSpawnRiseComplete: (cubeId: number, pendingMerge: PendingMergeAnimation | null) => void
  onPromotionComplete: (promotion: PromotionResult) => void
}

interface CubeMeshView {
  group: THREE.Group
  meshes: THREE.Mesh[]
  targetQuaternion: THREE.Quaternion
  targetPosition: THREE.Vector3
  pendingMerge: PendingMergeAnimation | null
  animation: {
    kind: 'roll' | 'spawn'
    newLayer?: THREE.Object3D[]
    fromPosition: THREE.Vector3
    fromQuaternion: THREE.Quaternion
    elapsed: number
    duration: number
    blocksInput: boolean
  } | null
}

interface StackLayerAnimation {
  object: THREE.Group
  targetCubeId: number
  points: number
  targetLevel: number
  startPosition: THREE.Vector3
  startQuaternion: THREE.Quaternion
  targetPosition: THREE.Vector3
  targetQuaternion: THREE.Quaternion
  elapsed: number
  duration: number
}

const TOPPLE_TIME = 0.82
const BREAK_TIME = TOPPLE_TIME + 0.09
const DROP_TIME = 0.21

interface ToppleAnimation {
  motion?: ReturnType<typeof gravityMotion>
  layers: Array<{
    impact?: { position: THREE.Vector3; breakSurface: () => void }
    object: THREE.Group
    startPosition: THREE.Vector3
    startQuaternion: THREE.Quaternion
    spreadPosition: THREE.Vector3
    targetPosition: THREE.Vector3
    targetQuaternion: THREE.Quaternion
  }>
  sourceCubeId: number
  toppleLandings: ToppleLanding[]
  anchoredCubeIds: number[]
  spilled: boolean
  displaced: Array<{ cubeId: number; view: CubeMeshView; target: THREE.Vector3 }>
  elapsed: number
  duration: number
}

interface PromotionAnimation {
  promotion: PromotionResult
  pieces: Array<{
    object: THREE.Group
    start: THREE.Vector3
    target: THREE.Vector3
    startQuaternion: THREE.Quaternion
    targetScale: number
  }>
  displaced: Array<{ id: number; view: CubeMeshView; target: THREE.Vector3 }>
  outline: THREE.LineSegments
  blendedCube: THREE.Mesh
  blendedEdges: THREE.LineSegments
  elapsed: number
  duration: number
}

interface FloatingFeedback {
  sprite: THREE.Sprite
  material: THREE.SpriteMaterial
  texture: THREE.CanvasTexture
  startPosition: THREE.Vector3
  elapsed: number
  delay: number
  streamDelay?: number
  duration: number
  rise: number
  drift: number
  scale: number
}

export interface StackMergeStart {
  existingHeight: number
  sourceLayerCount: number
}

export class CubeView {
  private readonly scene: THREE.Scene
  private readonly board: BoardView
  private readonly cubeGeometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE)
  private readonly edgeGeometry = new THREE.EdgesGeometry(this.cubeGeometry, 25)
  private readonly largeCubeGeometries = new Map<number, THREE.BoxGeometry>()
  private readonly largeCubeEdgeGeometries = new Map<number, THREE.EdgesGeometry>()
  private readonly edgeMaterial = new THREE.LineBasicMaterial({
    color: '#11182a',
    transparent: true,
    opacity: 0.92,
  })
  readonly faceMaterials: THREE.MeshStandardMaterial[]
  private readonly cubeViews = new Map<number, CubeMeshView>()
  private readonly cubeMeshes: THREE.Mesh[] = []
  private readonly matchGlows: { overlay: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number }[] = []
  private readonly mergeAxis = new THREE.Vector3()
  private readonly mergeTilt = new THREE.Quaternion()
  private readonly stackAnimations: StackLayerAnimation[] = []
  private readonly floatingFeedback: FloatingFeedback[] = []
  private readonly identityQuaternion = new THREE.Quaternion()
  private noteFeedbackEnabled = false
  private readonly selector: THREE.Mesh
  private callbacks: CubeViewCallbacks
  private cubes: readonly CubeState[] = []
  private toppleAnimation: ToppleAnimation | null = null
  private promotionAnimation: PromotionAnimation | null = null
  private selectedCubeId: number | null = null

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, board: BoardView, callbacks: CubeViewCallbacks) {
    this.scene = scene
    this.board = board
    this.callbacks = callbacks
    this.faceMaterials = FACE_STYLES.map((style) => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 256
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas textures are unavailable.')

      context.fillStyle = style.color
      context.fillRect(0, 0, canvas.width, canvas.height)
      const gradient = context.createLinearGradient(0, 0, 256, 256)
      gradient.addColorStop(0, 'rgba(255,255,255,0.24)')
      gradient.addColorStop(0.45, 'rgba(255,255,255,0)')
      gradient.addColorStop(1, 'rgba(0,0,0,0.16)')
      context.fillStyle = gradient
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.strokeStyle = 'rgba(255,255,255,0.48)'
      context.lineWidth = 10
      context.strokeRect(13, 13, 230, 230)
      context.fillStyle = 'rgba(255,255,255,0.92)'
      context.font = 'bold 104px system-ui, sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(style.symbol, 128, 133)

      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
      return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.52, metalness: 0.04 })
    })

    this.selector = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.61, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    )
    this.selector.rotation.x = -Math.PI / 2
    this.selector.position.y = 0.035
    this.selector.visible = false
    this.board.group.add(this.selector)

  }

  setCallbacks(callbacks: CubeViewCallbacks): void {
    this.callbacks = callbacks
  }

  setNoteFeedbackEnabled(enabled: boolean): void {
    this.noteFeedbackEnabled = enabled
    if (!enabled) this.clearFloatingFeedback()
  }

  get meshes(): THREE.Mesh[] {
    return this.cubeMeshes
  }

  get selectedId(): number | null {
    return this.selectedCubeId
  }

  syncState(cubes: readonly CubeState[]): void {
    this.cubes = cubes
  }

  rebuildAll(cubes: readonly CubeState[]): void {
    this.syncState(cubes)
    this.selectedCubeId = null
    for (const view of this.cubeViews.values()) this.board.group.remove(view.group)
    this.cubeViews.clear()
    this.cubeMeshes.length = 0
    for (const glow of this.matchGlows) glow.overlay.removeFromParent()
    this.clearFloatingFeedback()
    for (const animation of this.stackAnimations) this.board.group.remove(animation.object)
    this.stackAnimations.length = 0
    if (this.toppleAnimation) {
      for (const layer of this.toppleAnimation.layers) this.board.group.remove(layer.object)
      this.toppleAnimation = null
    }
    if (this.promotionAnimation) {
      this.board.group.remove(this.promotionAnimation.outline)
      this.board.group.remove(this.promotionAnimation.blendedCube)
      this.board.group.remove(this.promotionAnimation.blendedEdges)
      for (const piece of this.promotionAnimation.pieces) this.board.group.remove(piece.object)
      this.promotionAnimation = null
    }

    for (const cube of cubes) {
      if (cube.active) this.createCubeView(cube)
    }
    this.selector.visible = false
  }

  refreshCubes(cubeIds: readonly number[]): void {
    for (const cubeId of cubeIds) {
      this.removeCubeView(cubeId)
      const cube = this.cubes[cubeId]
      if (cube?.active) this.createCubeView(cube)
    }
  }

  selectCube(cubeId: number): void {
    const cube = this.cubes[cubeId]
    if (!cube?.active) return
    this.selectedCubeId = cubeId
    const position = this.positionForCube(cube)
    this.selector.position.x = position.x
    this.selector.position.z = position.z
    this.selector.visible = true
  }

  clearSelection(): void {
    this.selectedCubeId = null
    this.selector.visible = false
  }

  updateSelector(elapsedTime: number): void {
    const material = this.selector.material
    if (material instanceof THREE.MeshBasicMaterial) {
      material.opacity = 0.72 + Math.sin(elapsedTime * 4) * 0.18
    }
  }

  beginRoll(
    cubeId: number,
    direction: FlipDirection,
    pendingMerge: PendingMergeAnimation | null,
    prePromotionTarget?: { row: number; column: number },
  ): void {
    const view = this.cubeViews.get(cubeId)
    if (!view) return
    view.animation = {
      kind: 'roll',
      fromPosition: view.group.position.clone(),
      fromQuaternion: view.group.quaternion.clone(),
      elapsed: 0,
      duration: 0.34,
      blocksInput: true,
    }
    view.pendingMerge = pendingMerge
    view.targetQuaternion.premultiply(this.rotationFor(direction))
    const cube = this.cubes[cubeId]
    if (cube) {
      const targetPosition = prePromotionTarget
        ? this.board.positionFor(prePromotionTarget.row, prePromotionTarget.column)
        : this.positionForCube(cube)
      view.targetPosition.copy(targetPosition)
      this.moveSelectorTo(view.targetPosition)
    }
  }

  private landings?: LandingEffects
  toppleSurface?: (landing: ToppleLanding) => { height: number; breakSurface: () => void } | undefined

  beginTopple(result: FlipResult): void {
    const view = this.cubeViews.get(result.cubeId)
    if (!view) return
    this.scene.updateMatrixWorld(true)
    const sourceCube = this.cubes[result.cubeId]
    const sourceSize = sourceCube ? cubeSize(sourceCube) : 1
    const fallingMeshes = view.meshes.slice(
      result.retainedHeight,
      result.retainedHeight + result.toppleLandings.length,
    )
    const targetPositions = result.toppleLandings.map((landing) => {
      const targetCube = this.cubes[landing.targetCubeId]
      const base = targetCube ? this.positionForCube(targetCube) : this.board.positionFor(landing.row, landing.column)
      return base.add(new THREE.Vector3(0, landing.targetLevel * this.layerSpacingFor(targetCube ?? sourceCube!), 0))
    })
    const surfaces = result.toppleLandings.map(landing => this.toppleSurface?.(landing))
    const hasSurface = surfaces.some(Boolean)
    const pivotHeight = view.targetPosition.y + result.retainedHeight * this.layerSpacingFor(sourceCube!)
    const settleHeight = Math.max(
      pivotHeight,
      ...targetPositions.map((position) => position.y),
    ) + 0.2
    const effects = result.pivotDirection ? (this.landings ??= new LandingEffects(this.board.group)) : undefined
    const layers = fallingMeshes.map((mesh, index) => {
      const landing = result.toppleLandings[index]
      const object = this.createFlyingLayer(mesh.material, sourceSize)
      const startPosition = mesh.getWorldPosition(new THREE.Vector3())
      const startQuaternion = mesh.getWorldQuaternion(new THREE.Quaternion())
      const targetPosition = targetPositions[index] ?? startPosition.clone()
      const spreadPosition = targetPosition.clone()
      spreadPosition.y = settleHeight
      const surface = surfaces[index]
      const impact = surface && {
        position: targetPosition.clone().setY(targetPosition.y + (surface.height + CUBE_SIZE) / 2),
        breakSurface: surface.breakSurface,
      }
      if (impact) spreadPosition.y = Math.max(spreadPosition.y, impact.position.y + 0.45)
      const targetQuaternion = landing
        ? this.layerQuaternionFor(landing.targetCubeId, landing.targetLevel)
        : startQuaternion.clone()
      object.position.copy(startPosition)
      object.quaternion.copy(startQuaternion)
      this.board.group.add(object)
      return {
        object,
        startPosition,
        startQuaternion,
        spreadPosition,
        impact,
        targetPosition,
        targetQuaternion,
      }
    })

    this.removeCubeView(result.cubeId)
    if (result.stackHeight - result.toppleLandings.length > 0) {
      const retainedCube = this.cubes[result.cubeId]
      if (retainedCube?.active) this.createCubeView(retainedCube)
    }
    this.selector.visible = false
    const displaced = (result.displacedCubeIds ?? []).flatMap((cubeId) => {
      const displacedView = this.cubeViews.get(cubeId)
      const displacedCube = this.cubes[cubeId]
      return displacedView && displacedCube
        ? [{ cubeId, view: displacedView, target: this.positionForCube(displacedCube) }]
        : []
    })
    const motion = effects && layers.length ? gravityMotion(layers, effects.emit) : undefined
    this.toppleAnimation = {
      motion,
      layers,
      sourceCubeId: result.cubeId,
      toppleLandings: result.toppleLandings.map((landing) => ({ ...landing })),
      anchoredCubeIds: [...result.anchoredCubeIds],
      spilled: result.spilled,
      displaced,
      elapsed: 0,
      duration: motion?.duration ?? (hasSurface ? BREAK_TIME + DROP_TIME : TOPPLE_TIME),
    }
  }

  onScore?: (position: THREE.Vector3, color: FaceId, points: number) => void

  beginStackMerge(cubeId: number, matchingBands: MatchBand[], stackHeight: number, points: number): StackMergeStart {
    const view = this.cubeViews.get(cubeId)
    if (!view) return { existingHeight: 0, sourceLayerCount: 0 }
    const cube = this.cubes[cubeId]
    const layerSpacing = cube ? this.layerSpacingFor(cube) : LAYER_SPACING
    // Preserve this before adding visual placeholder layers below. The caller
    // uses it to select the first incoming arpeggio tone and its stack color.
    const existingHeight = view.meshes.length

    this.scene.updateMatrixWorld(true)
    const sourceLayers: Array<{
      position: THREE.Vector3
      quaternion: THREE.Quaternion
      material: THREE.Material | THREE.Material[]
    }> = []
    for (const band of matchingBands) {
      const matchedView = this.cubeViews.get(band.cubeId)
      if (!matchedView) continue
      for (const mesh of matchedView.meshes.slice(band.fromLevel)) {
        sourceLayers.push({
          position: mesh.getWorldPosition(new THREE.Vector3()),
          quaternion: mesh.getWorldQuaternion(new THREE.Quaternion()),
          material: mesh.material,
        })
      }
    }

    for (const band of matchingBands) {
      this.removeCubeView(band.cubeId)
      const supportingCube = this.cubes[band.cubeId]
      if (supportingCube?.active) this.createCubeView(supportingCube)
    }

    sourceLayers.forEach((source, index) => {
      const object = this.createFlyingLayer(source.material, cube ? cubeSize(cube) : 1)
      const face = object.children[0]
      if (face instanceof THREE.Mesh) this.glowLayer(face)
      object.position.copy(source.position)
      object.quaternion.copy(source.quaternion)
      this.board.group.add(object)

      const targetLevel = existingHeight + index
      this.stackAnimations.push({
        object,
        targetCubeId: cubeId,
        points: index === sourceLayers.length - 1 ? points : 0,
        targetLevel,
        startPosition: source.position,
        startQuaternion: source.quaternion,
        targetPosition: view.targetPosition.clone().add(
          new THREE.Vector3(0, targetLevel * layerSpacing, 0),
        ),
        targetQuaternion: this.layerQuaternionFor(cubeId, targetLevel),
        elapsed: -index * 0.13,
        duration: 0.46,
      })
    })

    if (existingHeight + sourceLayers.length !== stackHeight) {
      while (view.meshes.length + sourceLayers.length < stackHeight) {
        this.addCubeLayer(view, cubeId, view.meshes.length)
      }
    }
    return { existingHeight, sourceLayerCount: sourceLayers.length }
  }

  beginSpawn(cubeId: number): void {
    const cube = this.cubes[cubeId]
    if (!cube?.active) return
    const existing = cube.height > 1 ? this.cubeViews.get(cubeId) : undefined
    const view = existing ?? this.createCubeView(cube)
    const fromPosition = view.targetPosition.clone()
    let newLayer: THREE.Object3D[] | undefined
    if (existing) {
      const first = view.group.children.length
      this.addCubeLayer(view, cubeId, cube.height - 1)
      newLayer = view.group.children.slice(first)
      for (const piece of newLayer) piece.scale.setScalar(0)
    } else {
      fromPosition.y = -0.42
    }
    view.group.position.copy(fromPosition)
    view.animation = {
      kind: 'spawn',
      newLayer,
      fromPosition,
      fromQuaternion: view.targetQuaternion.clone(),
      elapsed: 0,
      duration: 0.48,
      blocksInput: false,
    }
  }

  beginPromotion(promotion: PromotionResult, matchingBands: readonly MatchBand[]): void {
    const source = this.cubeViews.get(promotion.cubeId)
    const cube = this.cubes[promotion.cubeId]
    if (!source || !cube || this.promotionAnimation) {
      this.callbacks.onPromotionComplete(promotion)
      return
    }
    this.scene.updateMatrixWorld(true)
    const sourcePieces: Array<{
      position: THREE.Vector3
      quaternion: THREE.Quaternion
      material: THREE.Material | THREE.Material[]
    }> = source.meshes.map((mesh) => ({
      position: mesh.getWorldPosition(new THREE.Vector3()),
      quaternion: mesh.getWorldQuaternion(new THREE.Quaternion()),
      material: mesh.material,
    }))
    for (const band of matchingBands) {
      const matchedView = this.cubeViews.get(band.cubeId)
      if (!matchedView) continue
      for (const mesh of matchedView.meshes.slice(band.fromLevel)) {
        sourcePieces.push({
          position: mesh.getWorldPosition(new THREE.Vector3()),
          quaternion: mesh.getWorldQuaternion(new THREE.Quaternion()),
          material: mesh.material,
        })
      }
    }
    this.removeCubeView(promotion.cubeId)
    for (const band of matchingBands) this.removeCubeView(band.cubeId)

    const side = CUBE_SIZE + (promotion.size - 1) * 1.18
    const geometry = new THREE.BoxGeometry(side, side, side)
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 25),
      new THREE.LineBasicMaterial({ color: '#f6d978', transparent: true, opacity: 0.12 }),
    )
    const targetCenter = this.positionForCube(cube)
    outline.position.copy(targetCenter)
    this.board.group.add(outline)
    const blendedMaterial = this.faceMaterials[cube.faces.top].clone()
    blendedMaterial.transparent = true
    blendedMaterial.opacity = 0
    const blendedCube = new THREE.Mesh(geometry, blendedMaterial)
    blendedCube.position.copy(targetCenter)
    blendedCube.castShadow = true
    blendedCube.receiveShadow = true
    this.board.group.add(blendedCube)
    const blendedEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, 25),
      new THREE.LineBasicMaterial({ color: '#f6fbff', transparent: true, opacity: 0 }),
    )
    blendedEdges.position.copy(targetCenter)
    blendedEdges.renderOrder = 3
    this.board.group.add(blendedEdges)
    // Eight scaled unit cubes exactly tessellate the final large-cube volume:
    // each child side is half the large side, with no visible construction gaps.
    const childHalfSpan = side / 4
    const childScale = side / (2 * CUBE_SIZE)
    const latticeOffsets = [-1, 1].flatMap((vertical) => [-1, 1].flatMap((row) => (
      [-0.5, 0.5].map((column) => new THREE.Vector3(
        column * side / 2,
        vertical * childHalfSpan,
        row * childHalfSpan,
      ))
    )))
    const pieces = sourcePieces.slice(0, 8).map((piece, index) => {
      const object = this.createFlyingLayer(piece.material, 1, false)
      object.position.copy(piece.position)
      object.quaternion.copy(piece.quaternion)
      this.board.group.add(object)
      return {
        object,
        start: piece.position,
        target: targetCenter.clone().add(latticeOffsets[index] ?? new THREE.Vector3()),
        startQuaternion: piece.quaternion,
        targetScale: childScale,
      }
    })
    const displaced = promotion.displacedCubeIds.flatMap((id) => {
      const view = this.cubeViews.get(id)
      const displacedCube = this.cubes[id]
      return view && displacedCube ? [{ id, view, target: this.positionForCube(displacedCube) }] : []
    })
    this.promotionAnimation = {
      promotion,
      pieces,
      displaced,
      outline,
      blendedCube,
      blendedEdges,
      elapsed: 0,
      duration: 1.34,
    }
  }

  showStackNotes(cubeId: number, notes: Array<{
    name: string
    color: FaceId
    level?: number
    delay?: number
  }>): void {
    if (!this.noteFeedbackEnabled) return
    const view = this.cubeViews.get(cubeId)
    const cube = this.cubes[cubeId]
    if (!view || !cube) return
    const layerSpacing = this.layerSpacingFor(cube)
    const firstLevel = view.meshes.length
    const anchorLevel = notes[0]?.level ?? firstLevel
    for (const [index, note] of notes.entries()) {
      const noteLevel = note.level ?? firstLevel + index
      this.addFloatingFeedback({
        text: note.name,
        color: FACE_STYLES[note.color]?.color ?? '#f6fbff',
        position: view.targetPosition.clone().add(new THREE.Vector3(
          0,
          (anchorLevel + (noteLevel - anchorLevel) * 0.9) * layerSpacing + layerSpacing * 0.62,
          0,
        )),
        delay: note.delay ?? 0.43 + index * 0.13,
        streamDelay: 0.43,
        duration: 4.5,
        rise: 2.1,
        drift: 0,
        scale: 0.48,
      })
    }
  }

  showPromotionNotes(cubeId: number, notes: Array<{ name: string; color: FaceId }>): void {
    if (!this.noteFeedbackEnabled) return
    const view = this.cubeViews.get(cubeId)
    const cube = this.cubes[cubeId]
    if (!view || !cube) return
    const topOfCube = this.layerSpacingFor(cube) * 0.76
    for (const [index, note] of notes.entries()) {
      this.addFloatingFeedback({
        text: note.name,
        color: FACE_STYLES[note.color]?.color ?? '#f6fbff',
        position: view.targetPosition.clone().add(new THREE.Vector3(
          0,
          topOfCube + index * 0.38,
          0,
        )),
        delay: 0.43 + index * 0.28,
        duration: 2.1,
        rise: 0.24,
        drift: 0,
        scale: 0.4,
      })
    }
  }

  showPromotionChord(cubeId: number, chordName: string, color: FaceId): void {
    if (!this.noteFeedbackEnabled) return
    const view = this.cubeViews.get(cubeId)
    const cube = this.cubes[cubeId]
    if (!view || !cube) return
    this.addFloatingFeedback({
      text: chordName,
      color: FACE_STYLES[color]?.color ?? '#f6d978',
      position: view.targetPosition.clone().add(new THREE.Vector3(0, this.layerSpacingFor(cube) * 0.76, 0)),
      delay: 0.85,
      duration: 4.0,
      rise: 0.82,
      drift: 0.04,
      scale: 0.58,
    })
  }

  setPendingMerge(cubeId: number, pendingMerge: PendingMergeAnimation): void {
    const view = this.cubeViews.get(cubeId)
    if (!view) return
    view.pendingMerge = pendingMerge
    if (view.animation) view.animation.blocksInput = true
  }

  flashMatches(cubeId: number, matchingCubeIds: readonly number[]): void {
    for (const id of [cubeId, ...matchingCubeIds]) {
      this.glowLayer(this.cubeViews.get(id)?.meshes.at(-1))
    }
  }

  // A separate overlay keeps the shared face texture and other towers untouched.
  private glowLayer(mesh?: THREE.Mesh) {
    if (!mesh || !(mesh.material instanceof THREE.MeshStandardMaterial)) return
    let glow = this.matchGlows.find(g => g.overlay.parent === mesh)
      ?? this.matchGlows.find(g => !g.overlay.parent)
    if (!glow) {
      const overlay = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }))
      glow = { overlay, age: 0 }
      this.matchGlows.push(glow)
    }
    glow.age = 0
    glow.overlay.geometry = mesh.geometry
    glow.overlay.material.map = mesh.material.map
    glow.overlay.material.opacity = 0
    mesh.add(glow.overlay)
  }

  get isInputBlocked(): boolean {
    if (this.toppleAnimation !== null || this.promotionAnimation !== null || this.stackAnimations.length > 0) return true
    return [...this.cubeViews.values()].some((view) => view.animation?.blocksInput === true)
  }

  get hasMotion(): boolean {
    return this.toppleAnimation !== null
      || this.matchGlows.some(g => g.overlay.parent !== null)
      || this.promotionAnimation !== null
      || this.stackAnimations.length > 0
      || [...this.cubeViews.values()].some((view) => view.animation !== null)
  }

  get hasStackAnimations(): boolean {
    return this.stackAnimations.length > 0
  }

  update(delta: number): void {
    this.landings?.update(delta)
    this.updateFloatingFeedback(delta)
    for (const [id, view] of this.cubeViews) {
      if (view.animation) {
        view.animation.elapsed += delta
        const progress = Math.min(1, view.animation.elapsed / view.animation.duration)
        const eased = progress * progress * (3 - 2 * progress)
        view.group.position.lerpVectors(view.animation.fromPosition, view.targetPosition, eased)
        if (view.animation.newLayer) {
          for (const piece of view.animation.newLayer) piece.scale.setScalar(eased)
        } else {
          view.group.position.y += Math.sin(Math.PI * eased) * 0.18
        }
        view.group.quaternion.slerpQuaternions(
          view.animation.fromQuaternion,
          view.targetQuaternion,
          eased,
        )
        if (progress >= 1) {
          const kind = view.animation.kind
          const pendingMerge = view.pendingMerge
          view.group.position.copy(view.targetPosition)
          view.group.quaternion.copy(view.targetQuaternion)
          view.animation = null
          view.pendingMerge = null
          if (kind === 'spawn') {
            this.callbacks.onSpawnRiseComplete(id, pendingMerge)
          } else {
            this.callbacks.onRollComplete(id, pendingMerge)
          }
        }
      } else {
        view.group.position.copy(view.targetPosition)
        view.group.quaternion.copy(view.targetQuaternion)
      }

    }

    for (const glow of this.matchGlows) {
      if (!glow.overlay.parent) continue
      glow.age += delta
      const t = Math.min(1, glow.age / .32)
      // Quick bloom, then a soft tail as each incoming layer locks in.
      glow.overlay.material.opacity = .35 * Math.sin(Math.PI * Math.sqrt(t)) ** 2
      if (t === 1) glow.overlay.removeFromParent()
    }

    const hadStackAnimations = this.stackAnimations.length > 0
    for (let index = this.stackAnimations.length - 1; index >= 0; index -= 1) {
      const animation = this.stackAnimations[index]
      if (!animation) continue
      animation.elapsed += delta
      if (animation.elapsed < 0) continue

      const progress = Math.min(1, animation.elapsed / animation.duration)
      // Leave enough frames for the squash and elastic return at lower refresh rates.
      const contact = .65
      const flight = Math.min(1, progress / contact)
      const eased = flight * flight * (3 - 2 * flight)
      animation.object.position.lerpVectors(
        animation.startPosition,
        animation.targetPosition,
        eased,
      )
      const horizontalDistance = Math.hypot(
        animation.targetPosition.x - animation.startPosition.x,
        animation.targetPosition.z - animation.startPosition.z,
      )
      // A quick lift and a longer accelerating descent into the stack.
      const arc = 4 * flight * (1 - flight)
      animation.object.position.y += arc * (.5 + horizontalDistance * .13)
      animation.object.quaternion.slerpQuaternions(
        animation.startQuaternion,
        animation.targetQuaternion,
        eased,
      )

      if (flight < 1 && horizontalDistance > 0) {
        this.mergeAxis.subVectors(animation.targetPosition, animation.startPosition).setY(0).normalize()
        this.mergeAxis.crossVectors(animation.object.up, this.mergeAxis)
        // Lead into the jump, then brake and square up before contact.
        const lean = .105 * Math.sin(2 * Math.PI * flight) * arc
        animation.object.quaternion.premultiply(this.mergeTilt.setFromAxisAngle(this.mergeAxis, lean))
      }
      if (flight === 1 && progress < 1) {
        const t = (progress - contact) / (1 - contact)
        // Ease through a broad compression, a smaller stretch, then rest.
        const squash = 1.35 * (t < .3
          ? .075 * Math.sin(Math.PI * .5 * t / .3)
          : t < .7
            ? .0225 + .0525 * Math.cos(Math.PI * (t - .3) / .4)
            : -.015 * (1 + Math.cos(Math.PI * (t - .7) / .3)))
        // Keep the bottom planted even when the cube has rolled onto its side.
        const up = this.mergeAxis.copy(animation.object.up).applyQuaternion(this.mergeTilt.copy(animation.targetQuaternion).invert())
        const axis = Math.abs(up.x) > .5 ? 'x' : Math.abs(up.z) > .5 ? 'z' : 'y'
        animation.object.scale.setScalar(1 + squash / 2)
        animation.object.scale[axis] = 1 - squash
        animation.object.position.y -= CUBE_SIZE * squash / 2
      }

      if (progress >= 1) {
        this.board.group.remove(animation.object)
        const targetView = this.cubeViews.get(animation.targetCubeId)
        if (targetView) {
          const targetCube = this.cubes[animation.targetCubeId]
          if (targetCube && cubeSize(targetCube) > 1) {
            this.addLargeCubeLayer(targetView, targetCube, animation.targetLevel)
          } else {
            this.addCubeLayer(targetView, animation.targetCubeId, animation.targetLevel)
          }
          if (animation.points && targetCube) {
            this.onScore?.(animation.targetPosition, exposedColorOf(targetCube), animation.points)
          }
          this.glowLayer(targetView.meshes.at(-1))
        }
        this.stackAnimations.splice(index, 1)
      }
    }
    if (hadStackAnimations && this.stackAnimations.length === 0) {
      this.callbacks.onStackAnimationsComplete()
    }

    if (this.promotionAnimation) {
      const animation = this.promotionAnimation
      animation.elapsed += delta
      const progress = Math.min(1, animation.elapsed / animation.duration)
      const arrangeProgress = Math.min(1, progress / 0.52)
      const arrangeEased = arrangeProgress * arrangeProgress * (3 - 2 * arrangeProgress)
      const blendProgress = Math.min(1, Math.max(0, (progress - 0.58) / 0.18))
      const blendEased = blendProgress * blendProgress * (3 - 2 * blendProgress)
      const disappearProgress = Math.min(1, Math.max(0, (progress - 0.79) / 0.21))
      const disappearEased = disappearProgress * disappearProgress * (3 - 2 * disappearProgress)
      for (const piece of animation.pieces) {
        piece.object.position.lerpVectors(piece.start, piece.target, arrangeEased)
        piece.object.position.y += Math.sin(Math.PI * arrangeProgress) * 0.32
        piece.object.quaternion.slerpQuaternions(piece.startQuaternion, this.identityQuaternion, arrangeEased)
        const assembledScale = 1 + (piece.targetScale - 1) * arrangeEased
        piece.object.scale.setScalar(assembledScale * (1 - disappearEased * 0.88))
      }
      const outlineMaterial = animation.outline.material
      if (outlineMaterial instanceof THREE.LineBasicMaterial) {
        outlineMaterial.opacity = 0.08 + Math.sin(Math.PI * arrangeProgress) * 0.6 * (1 - blendEased)
      }
      animation.outline.scale.setScalar(0.9 + arrangeEased * 0.1)
      const blendMaterial = animation.blendedCube.material
      if (blendMaterial instanceof THREE.MeshStandardMaterial) blendMaterial.opacity = blendEased
      const blendedEdgeMaterial = animation.blendedEdges.material
      if (blendedEdgeMaterial instanceof THREE.LineBasicMaterial) blendedEdgeMaterial.opacity = blendEased * 0.9
      for (const displaced of animation.displaced) {
        displaced.view.group.position.lerpVectors(displaced.view.targetPosition, displaced.target, arrangeEased)
        displaced.view.group.position.y += Math.sin(Math.PI * arrangeProgress) * 0.24
      }
      if (progress >= 1) {
        this.board.group.remove(animation.outline)
        this.board.group.remove(animation.blendedCube)
        this.board.group.remove(animation.blendedEdges)
        animation.blendedCube.geometry.dispose()
        disposeMaterial(animation.blendedCube.material)
        animation.blendedEdges.geometry.dispose()
        disposeMaterial(animation.blendedEdges.material)
        for (const piece of animation.pieces) this.board.group.remove(piece.object)
        for (const displaced of animation.displaced) this.removeCubeView(displaced.id)
        this.refreshCubes([animation.promotion.cubeId, ...animation.promotion.displacedCubeIds])
        this.promotionAnimation = null
        this.callbacks.onPromotionComplete(animation.promotion)
      }
    }

    if (this.toppleAnimation) {
      const previous = this.toppleAnimation.elapsed
      this.toppleAnimation.elapsed += delta
      const elapsed = this.toppleAnimation.elapsed
      const progress = Math.min(1, elapsed / TOPPLE_TIME)
      const unfoldEnd = 0.64

      const motion = this.toppleAnimation.motion
      if (motion) motion.update(previous, elapsed)
      else for (const layer of this.toppleAnimation.layers) {
        if (progress < unfoldEnd) {
          const unfold = progress / unfoldEnd
          const eased = unfold * unfold * (3 - 2 * unfold)
          layer.object.position.lerpVectors(layer.startPosition, layer.spreadPosition, eased)
          layer.object.position.y += Math.sin(Math.PI * unfold) * 0.16
          if (layer.impact) {
            // Lift clear of the obstacle before moving across its edge.
            const lift = Math.min(1, unfold / 0.32)
            layer.object.position.y = layer.startPosition.y +
              (layer.spreadPosition.y - layer.startPosition.y) * lift * (2 - lift)
          }
          layer.object.quaternion.slerpQuaternions(
            layer.startQuaternion,
            layer.targetQuaternion,
            eased,
          )
        } else {
          const settle = (progress - unfoldEnd) / (1 - unfoldEnd)
          const gravity = settle * settle
          layer.object.position.lerpVectors(layer.spreadPosition, layer.impact?.position ?? layer.targetPosition, gravity)
          if (layer.impact && elapsed >= BREAK_TIME) {
            const drop = Math.min(1, (elapsed - BREAK_TIME) / DROP_TIME)
            layer.object.position.lerpVectors(layer.impact.position, layer.targetPosition, drop * drop)
          } else if (!layer.impact && settle > 0.78) {
            layer.object.position.y += Math.sin((settle - 0.78) / 0.22 * Math.PI) * 0.035
          }
          layer.object.quaternion.copy(layer.targetQuaternion)
        }
      }
      for (const displaced of this.toppleAnimation.displaced) {
        displaced.view.group.position.lerpVectors(displaced.view.targetPosition, displaced.target, progress)
        displaced.view.group.position.y += Math.sin(Math.PI * progress) * 0.16
      }

      if (!motion && elapsed >= BREAK_TIME && previous < BREAK_TIME) {
        for (const layer of this.toppleAnimation.layers) layer.impact?.breakSurface()
      }
      if (elapsed >= this.toppleAnimation.duration) {
        const result: ToppleAnimationResult = {
          sourceCubeId: this.toppleAnimation.sourceCubeId,
          toppleLandings: this.toppleAnimation.toppleLandings.map((landing) => ({ ...landing })),
          anchoredCubeIds: [...this.toppleAnimation.anchoredCubeIds],
          spilled: this.toppleAnimation.spilled,
          displacedCubeIds: this.toppleAnimation.displaced.map(({ cubeId }) => cubeId),
        }
        for (const layer of this.toppleAnimation.layers) this.board.group.remove(layer.object)
        this.toppleAnimation = null
        this.callbacks.onToppleComplete(result)
      }
    }
  }

  dispose(): void {
    for (const glow of this.matchGlows) glow.overlay.material.dispose()
    this.landings?.dispose()
    this.rebuildAll([])
    this.cubeGeometry.dispose()
    this.edgeGeometry.dispose()
    for (const geometry of this.largeCubeGeometries.values()) geometry.dispose()
    for (const geometry of this.largeCubeEdgeGeometries.values()) geometry.dispose()
    this.largeCubeGeometries.clear()
    this.largeCubeEdgeGeometries.clear()
    this.edgeMaterial.dispose()
    for (const material of this.faceMaterials) {
      material.map?.dispose()
      material.dispose()
    }
    this.selector.geometry.dispose()
    disposeMaterial(this.selector.material)
  }

  private createCubeView(cube: CubeState): CubeMeshView {
    const group = new THREE.Group()
    const targetPosition = this.positionForCube(cube)
    const targetQuaternion = this.quaternionFor(cube)
    group.position.copy(targetPosition)
    group.quaternion.copy(targetQuaternion)

    const view: CubeMeshView = {
      group,
      meshes: [],
      targetQuaternion,
      targetPosition,
      pendingMerge: null,
      animation: null,
    }
    if ((cube.size ?? 1) > 1) {
      for (let level = 0; level < cube.height; level += 1) {
        this.addLargeCubeLayer(view, cube, level)
      }
    } else {
      for (let level = 0; level < cube.height; level += 1) {
        this.addCubeLayer(view, cube.id, level)
      }
    }
    this.board.group.add(group)
    this.cubeViews.set(cube.id, view)
    return view
  }

  private addCubeLayer(view: CubeMeshView, cubeId: number, level: number): void {
    const worldVerticalOffset = new THREE.Vector3(0, level * (LAYER_SPACING), 0)
    const localOffset = worldVerticalOffset.applyQuaternion(view.targetQuaternion.clone().invert())
    const localQuaternion = view.targetQuaternion.clone().invert().multiply(
      this.layerQuaternionFor(cubeId, level),
    )
    const mesh = new THREE.Mesh(this.cubeGeometry, this.faceMaterials[this.layerColorFor(cubeId, level)])
    mesh.position.copy(localOffset)
    mesh.quaternion.copy(localQuaternion)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.cubeId = cubeId
    mesh.userData.level = level
    mesh.name = `Tower ${cubeId + 1}, layer ${level + 1}`
    view.group.add(mesh)
    view.meshes.push(mesh)
    this.cubeMeshes.push(mesh)

    const edges = new THREE.LineSegments(this.edgeGeometry, this.edgeMaterial)
    edges.position.copy(localOffset)
    edges.quaternion.copy(localQuaternion)
    edges.renderOrder = 2
    view.group.add(edges)
  }

  private addLargeCubeLayer(view: CubeMeshView, cube: CubeState, level: number): void {
    const size = cube.size ?? 1
    const side = CUBE_SIZE + (size - 1) * 1.18
    const geometry = this.largeCubeGeometryFor(size)
    const color = level === 0 ? cube.faces.top : cube.stackLayers[level - 1]?.faces.top ?? cube.faces.top
    // Stack layers must remain upright in world space after their base cube rolls.
    // Positioning them on the group's local Y axis rotates the stack sideways whenever
    // the base is turned, which made re-formed large stacks look horizontal.
    const worldVerticalOffset = new THREE.Vector3(0, level * side, 0)
    const localOffset = worldVerticalOffset.applyQuaternion(view.targetQuaternion.clone().invert())
    const localQuaternion = view.targetQuaternion.clone().invert().multiply(
      this.layerQuaternionFor(cube.id, level),
    )
    const mesh = new THREE.Mesh(geometry, this.faceMaterials[color])
    mesh.position.copy(localOffset)
    mesh.quaternion.copy(localQuaternion)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.cubeId = cube.id
    mesh.name = `Large cube ${cube.id + 1}, layer ${level + 1}, ${size} by ${size} by ${size}`
    view.group.add(mesh)
    view.meshes.push(mesh)
    this.cubeMeshes.push(mesh)
    const edges = new THREE.LineSegments(this.largeCubeEdgeGeometryFor(size), this.edgeMaterial)
    edges.position.copy(localOffset)
    edges.quaternion.copy(localQuaternion)
    edges.renderOrder = 2
    view.group.add(edges)
  }

  private removeCubeView(cubeId: number): void {
    const view = this.cubeViews.get(cubeId)
    if (!view) return
    this.board.group.remove(view.group)
    for (const mesh of view.meshes) {
      const meshIndex = this.cubeMeshes.indexOf(mesh)
      if (meshIndex >= 0) this.cubeMeshes.splice(meshIndex, 1)
    }
    this.cubeViews.delete(cubeId)
  }

  private createFlyingLayer(
    material: THREE.Material | THREE.Material[],
    size = 1,
    includeEdges = true,
  ): THREE.Group {
    const object = new THREE.Group()
    const geometry = size === 1 ? this.cubeGeometry : this.largeCubeGeometryFor(size)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    object.add(mesh)
    if (includeEdges) {
      const edgeGeometry = size === 1 ? this.edgeGeometry : this.largeCubeEdgeGeometryFor(size)
      const edges = new THREE.LineSegments(edgeGeometry, this.edgeMaterial)
      edges.renderOrder = 2
      object.add(edges)
    }
    return object
  }

  private largeCubeGeometryFor(size: number): THREE.BoxGeometry {
    const cached = this.largeCubeGeometries.get(size)
    if (cached) return cached
    const side = CUBE_SIZE + (size - 1) * 1.18
    const geometry = new THREE.BoxGeometry(side, side, side)
    this.largeCubeGeometries.set(size, geometry)
    return geometry
  }

  private largeCubeEdgeGeometryFor(size: number): THREE.EdgesGeometry {
    const cached = this.largeCubeEdgeGeometries.get(size)
    if (cached) return cached
    const geometry = new THREE.EdgesGeometry(this.largeCubeGeometryFor(size), 25)
    this.largeCubeEdgeGeometries.set(size, geometry)
    return geometry
  }

  private moveSelectorTo(position: THREE.Vector3): void {
    this.selector.position.x = position.x
    this.selector.position.z = position.z
  }

  private positionForCube(cube: CubeState): THREE.Vector3 {
    const size = cube.size ?? 1
    const position = this.board.positionFor(cube.row + (size - 1) / 2, cube.column + (size - 1) / 2)
    const side = CUBE_SIZE + (size - 1) * 1.18
    position.y += (side - CUBE_SIZE) / 2
    return position
  }

  private layerSpacingFor(cube: CubeState): number {
    const size = cubeSize(cube)
    return size === 1 ? LAYER_SPACING : CUBE_SIZE + (size - 1) * 1.18
  }

  private rotationFor(direction: FlipDirection): THREE.Quaternion {
    const axis = direction === 'east' || direction === 'west'
      ? new THREE.Vector3(0, 0, 1)
      : new THREE.Vector3(1, 0, 0)
    const angle = direction === 'east' || direction === 'north' ? -FLIP_ANGLE : FLIP_ANGLE
    return new THREE.Quaternion().setFromAxisAngle(axis, angle)
  }

  private quaternionFor(cube: CubeState): THREE.Quaternion {
    return this.quaternionForTurns(cube.initialTurns)
  }

  private quaternionForTurns(turns: FlipDirection[]): THREE.Quaternion {
    const quaternion = new THREE.Quaternion()
    for (const turn of turns) quaternion.premultiply(this.rotationFor(turn))
    return quaternion
  }

  private layerQuaternionFor(cubeId: number, level: number): THREE.Quaternion {
    const cube = this.cubes[cubeId]
    if (!cube || level === 0) return cube ? this.quaternionFor(cube) : new THREE.Quaternion()
    const layer = cube.stackLayers[level - 1]
    return layer ? this.quaternionForTurns(layer.initialTurns) : this.quaternionFor(cube)
  }

  private layerColorFor(cubeId: number, level: number): number {
    const cube = this.cubes[cubeId]
    if (!cube || level === 0) return cube?.faces.top ?? 0
    return cube.stackLayers[level - 1]?.faces.top ?? cube.faces.top
  }

  private addFloatingFeedback(options: {
    text: string
    color: string
    position: THREE.Vector3
    delay: number
    streamDelay?: number
    duration: number
    rise: number
    drift: number
    scale: number
  }): void {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 192
    const context = canvas.getContext('2d')
    if (!context) return

    context.clearRect(0, 0, canvas.width, canvas.height)
    context.font = '700 110px ui-rounded, system-ui, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.shadowColor = options.color
    context.shadowBlur = 32
    context.strokeStyle = options.color
    context.lineWidth = 15
    context.strokeText(options.text, canvas.width / 2, 99)
    context.shadowBlur = 0
    context.strokeStyle = '#07102583'
    context.lineWidth = 10
    context.strokeText(options.text, canvas.width / 2, 99)
    context.fillStyle = '#f8fbff'
    context.fillText(options.text, canvas.width / 2, 99)

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    })
    const sprite = new THREE.Sprite(material)
    sprite.position.copy(options.position)
    sprite.scale.set(options.scale * canvas.width / canvas.height, options.scale, 1)
    sprite.renderOrder = 100
    this.board.group.add(sprite)
    this.floatingFeedback.push({
      sprite,
      material,
      texture,
      startPosition: options.position,
      elapsed: 0,
      delay: options.delay,
      streamDelay: options.streamDelay,
      duration: options.duration,
      rise: options.rise,
      drift: options.drift,
      scale: options.scale,
    })
  }

  private updateFloatingFeedback(delta: number): void {
    for (let index = this.floatingFeedback.length - 1; index >= 0; index -= 1) {
      const feedback = this.floatingFeedback[index]
      if (!feedback) continue
      feedback.elapsed += delta
      const progress = (feedback.elapsed - feedback.delay) / feedback.duration
      if (progress < 0) continue
      if (progress >= 1) {
        this.disposeFloatingFeedback(feedback)
        this.floatingFeedback.splice(index, 1)
        continue
      }
      const movementProgress = feedback.streamDelay === undefined
        ? progress
        : Math.min(1, Math.max(0, (feedback.elapsed - feedback.streamDelay) / feedback.duration))
      const eased = movementProgress * movementProgress * (3 - 2 * movementProgress)
      feedback.sprite.position.copy(feedback.startPosition)
      feedback.sprite.position.y += eased * feedback.rise
      feedback.sprite.position.x += Math.sin(progress * Math.PI) * feedback.drift
      const fadeProgress = Math.max(0, (progress - 0.72) / 0.28)
      feedback.material.opacity = 0.88 * (1 - fadeProgress) ** 1.45
      const pop = 0.9 + Math.sin(Math.min(1, progress * 4) * Math.PI / 2) * 0.12
      feedback.sprite.scale.set(
        feedback.scale * 512 / 192 * pop,
        feedback.scale * pop,
        1,
      )
    }
  }

  private clearFloatingFeedback(): void {
    for (const feedback of this.floatingFeedback) this.disposeFloatingFeedback(feedback)
    this.floatingFeedback.length = 0
  }

  private disposeFloatingFeedback(feedback: FloatingFeedback): void {
    this.board.group.remove(feedback.sprite)
    feedback.texture.dispose()
    feedback.material.dispose()
  }
}

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  for (const entry of Array.isArray(material) ? material : [material]) entry.dispose()
}
