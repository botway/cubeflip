export const BOARD_SIZE = 4
export const EMPTY_CELL_COUNT = 3
export const RISE_INTERVAL = 1

export type FaceId = 0 | 1 | 2 | 3 | 4 | 5
export type FlipDirection = 'north' | 'south' | 'east' | 'west'

export interface CubeFaces {
  top: FaceId
  bottom: FaceId
  north: FaceId
  south: FaceId
  east: FaceId
  west: FaceId
}

export interface CubeState {
  id: number
  row: number
  column: number
  faces: CubeFaces
  initialTurns: FlipDirection[]
  height: number
  /** Side length in board cells. Normal stack layers are always size 1. */
  size?: number
  active: boolean
  stackLayers: Array<{ faces: CubeFaces; initialTurns: FlipDirection[] }>
}

export interface FlipResult {
  pivotDirection?: FlipDirection
  cubeId: number
  action: 'roll' | 'topple'
  moved: boolean
  blockedBy?: 'occupied' | 'topple-space'
  matchingCubeIds: number[]
  matchingBands: MatchBand[]
  points: number
  stackHeight: number
  toppledCubeIds: number[]
  toppleLandings: ToppleLanding[]
  anchoredCubeIds: number[]
  retainedHeight: number
  spilled: boolean
  promotion?: PromotionResult
  displacedCubeIds?: number[]
  spawnedCubeId?: number
}

export interface ToppleLanding {
  targetCubeId: number
  row: number
  column: number
  targetLevel: number
}

export interface MergeResult {
  cubeId: number
  matchingCubeIds: number[]
  matchingBands: MatchBand[]
  points: number
  stackHeight: number
  promotion?: PromotionResult
}

export interface PromotionResult {
  cubeId: number
  size: number
  sourceHeight: number
  /** The completed small-cube roll location before its footprint is lattice-snapped. */
  preSnapRow: number
  preSnapColumn: number
  displacedCubeIds: number[]
}

export interface MatchBand {
  cubeId: number
  fromLevel: number
}

const DIRECTION_OFFSETS: Record<FlipDirection, { row: number; column: number }> = {
  north: { row: -1, column: 0 },
  south: { row: 1, column: 0 },
  east: { row: 0, column: 1 },
  west: { row: 0, column: -1 },
}

function rotateFaces(faces: CubeFaces, direction: FlipDirection): CubeFaces {
  if (direction === 'east') {
    return {
      ...faces,
      top: faces.west,
      east: faces.top,
      bottom: faces.east,
      west: faces.bottom,
    }
  }

  if (direction === 'west') {
    return {
      ...faces,
      top: faces.east,
      west: faces.top,
      bottom: faces.west,
      east: faces.bottom,
    }
  }

  if (direction === 'south') {
    return {
      ...faces,
      top: faces.north,
      south: faces.top,
      bottom: faces.south,
      north: faces.bottom,
    }
  }

  return {
    ...faces,
    top: faces.south,
    north: faces.top,
    bottom: faces.north,
    south: faces.bottom,
  }
}

function randomFaceId(random: () => number): FaceId {
  return Math.floor(random() * 6) as FaceId
}

export function solidFaces(color: FaceId): CubeFaces {
  return {
    top: color,
    bottom: color,
    north: color,
    south: color,
    east: color,
    west: color,
  }
}

export function exposedColorOf(cube: CubeState): FaceId {
  return cube.stackLayers[cube.stackLayers.length - 1]?.faces.top ?? cube.faces.top
}

export function isMonochromeStack(cube: CubeState): boolean {
  const baseColor = cube.faces.top
  return cube.stackLayers.every((layer) => layer.faces.top === baseColor)
}

export function topBandStartOf(cube: CubeState): number {
  const topColor = exposedColorOf(cube)
  let level = cube.height - 1
  while (level > 0) {
    const colorBelow = level - 1 === 0
      ? cube.faces.top
      : cube.stackLayers[level - 2]?.faces.top
    if (colorBelow !== topColor) break
    level -= 1
  }
  return level
}

export function cubeSize(cube: CubeState): number {
  return cube.size ?? 1
}

export class CubeFlipGame {
  protected readonly random: () => number
  cubes: CubeState[] = []
  score = 0
  moves = 0
  gameOver = false

  get movesUntilRise(): number {
    return RISE_INTERVAL - (this.moves % RISE_INTERVAL)
  }

  constructor(random: () => number = Math.random) {
    this.random = random
    this.reset()
  }

  level?: number

  reset(): void {
    this.level = undefined
    this.score = 0
    this.moves = 0
    this.gameOver = false
    this.cubes = []

    const cellIndices = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, index) => index)
    for (let index = cellIndices.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(this.random() * (index + 1))
      const value = cellIndices[index]
      cellIndices[index] = cellIndices[swapIndex] ?? index
      cellIndices[swapIndex] = value ?? swapIndex
    }
    const emptyCells = new Set(cellIndices.slice(0, EMPTY_CELL_COUNT))

    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let column = 0; column < BOARD_SIZE; column += 1) {
        const cellIndex = row * BOARD_SIZE + column
        if (emptyCells.has(cellIndex)) continue

        const initialTurns: FlipDirection[] = []
        const faces = solidFaces(randomFaceId(this.random))

        this.cubes.push({
          id: this.cubes.length,
          row,
          column,
          faces,
          initialTurns,
          height: 1,
          active: true,
          stackLayers: [],
        })
      }
    }

  }

  protected allowsCell(_row: number, _column: number): boolean {
    return true
  }

  protected allowsToppleCell(row: number, column: number) {
    return this.allowsCell(row, column)
  }

  protected mergePoints(layers: number): number {
    return layers * 100
  }


  protected collisionHeight(cube: CubeState) {
    return cube.height + (this.isCovered(cube) ? 1 : 0)
  }

  protected isCovered(_cube: CubeState): boolean { return false }

  flip(cubeId: number, direction: FlipDirection): FlipResult {
    const cube = this.cubes[cubeId]
    if (!cube || !cube.active || this.gameOver || this.isCovered(cube)) {
      return {
        cubeId,
        action: 'roll',
        moved: false,
        matchingCubeIds: [],
        matchingBands: [],
        points: 0,
        stackHeight: 0,
        toppledCubeIds: [],
        toppleLandings: [],
        anchoredCubeIds: [],
        retainedHeight: 0,
        spilled: false,
      }
    }
    if (cubeSize(cube) > 1) {
      if (cube.height > 1) return this.toppleLargeStack(cube, direction)
      return this.rollLargeCube(cube, direction)
    }
    const level = this.level
    if (cube.height > 1 || level !== undefined) {
      return this.topple(cube, direction, level)
    }

    const offset = DIRECTION_OFFSETS[direction]
    const targetRow = cube.row + offset.row
    const targetColumn = cube.column + offset.column
    const isOccupied = this.isFootprintOccupied(targetRow, targetColumn, 1, cube.id)

    if (isOccupied || !this.allowsCell(targetRow, targetColumn)) {
      return {
        cubeId,
        action: 'roll',
        moved: false,
        blockedBy: 'occupied',
        matchingCubeIds: [],
        matchingBands: [],
        points: 0,
        stackHeight: cube.height,
        toppledCubeIds: [],
        toppleLandings: [],
        anchoredCubeIds: [],
        retainedHeight: 0,
        spilled: false,
      }
    }

    cube.faces = rotateFaces(cube.faces, direction)
    cube.initialTurns.push(direction)
    cube.row = targetRow
    cube.column = targetColumn
    this.moves += 1

    const matchingCubeIds = this.connectedMatchesFrom(cube)
    const matchingBands = this.matchBandsFor(matchingCubeIds)
    const merge = this.absorbMatch(cube, matchingBands)
    const spawnedCubeId = this.maybeSpawnCube()
    this.gameOver = false

    return {
      cubeId,
      action: 'roll',
      moved: true,
      matchingCubeIds,
      matchingBands,
      points: merge.points,
      stackHeight: merge.stackHeight,
      toppledCubeIds: [],
      toppleLandings: [],
      anchoredCubeIds: [],
      retainedHeight: 0,
      spilled: false,
      ...(merge.promotion ? { promotion: merge.promotion } : {}),
      ...(spawnedCubeId === null ? {} : { spawnedCubeId }),
    }
  }

  resolveToppleMatches(
    toppleLandings: ToppleLanding[],
    ignoredCubeIds: number[] = [],
    sameMoveCubeIds: number[] = [],
    allowSameMoveMatches = false,
  ): MergeResult[] {
    const ignoredSet = new Set(ignoredCubeIds)
    // Multiple layers may fold onto one tile. Only pre-existing layers count as support.
    const freshLevelByCubeId = new Map<number, number>()
    for (const { targetCubeId, targetLevel } of toppleLandings) {
      if (!freshLevelByCubeId.has(targetCubeId)) freshLevelByCubeId.set(targetCubeId, targetLevel)
    }
    const sameMoveSet = new Set([
      ...freshLevelByCubeId.keys(),
      ...sameMoveCubeIds,
    ])
    const landingOrder = new Map(
      toppleLandings.map((landing, index) => [landing.targetCubeId, index]),
    )
    const visited = new Set<number>()
    const plans: Array<{
      cubeId: number
      matchingCubeIds: number[]
      matchingBands: MatchBand[]
    }> = []

    const seedCubeIds = [...new Set(
      toppleLandings.map((landing) => landing.targetCubeId),
    )]
    for (const seedCubeId of seedCubeIds) {
      const origin = this.cubes[seedCubeId]
      if (!origin?.active || cubeSize(origin) > 1 || ignoredSet.has(origin.id) || visited.has(origin.id)) continue

      const component: CubeState[] = []
      const frontier = [origin]
      visited.add(origin.id)
      while (frontier.length > 0) {
        const current = frontier.shift()
        if (!current) continue
        component.push(current)

        for (const neighbor of this.neighborsOf(current)) {
          if (ignoredSet.has(neighbor.id)
            || visited.has(neighbor.id)
            || cubeSize(neighbor) !== cubeSize(current)
            || exposedColorOf(neighbor) !== exposedColorOf(current)
            || !this.exposedBandsOverlap(current, neighbor)) {
            continue
          }
          visited.add(neighbor.id)
          frontier.push(neighbor)
        }
      }

      const freshMembers = component.filter((cube) => freshLevelByCubeId.has(cube.id))
      const externalMembers = component.filter((cube) => !sameMoveSet.has(cube.id))
      const hasExternalMatchingSupport = freshMembers.some((cube) => {
        const freshLevel = freshLevelByCubeId.get(cube.id)
        return freshLevel !== undefined && topBandStartOf(cube) < freshLevel
      })
      const triggeredByFreshLanding = freshMembers.length > 0
        && (allowSameMoveMatches || externalMembers.length > 0 || hasExternalMatchingSupport)
      if (!triggeredByFreshLanding) continue

      const anchor = freshMembers.reduce((topmost, cube) => (
        (landingOrder.get(cube.id) ?? Number.POSITIVE_INFINITY)
          > (landingOrder.get(topmost.id) ?? Number.NEGATIVE_INFINITY)
          ? cube
          : topmost
      ))
      const matchingCubeIds = component
        .filter((cube) => cube.id !== anchor.id)
        .map((cube) => cube.id)
      if (matchingCubeIds.length === 0) continue
      plans.push({
        cubeId: anchor.id,
        matchingCubeIds,
        matchingBands: this.matchBandsFor(matchingCubeIds),
      })
    }

    const merges: MergeResult[] = []
    for (const plan of plans) {
      const cube = this.cubes[plan.cubeId]
      if (!cube?.active) continue
      const merge = this.absorbMatch(cube, plan.matchingBands)
      merges.push({
        cubeId: plan.cubeId,
        matchingCubeIds: plan.matchingCubeIds,
        matchingBands: plan.matchingBands,
        points: merge.points,
        stackHeight: merge.stackHeight,
        ...(merge.promotion ? { promotion: merge.promotion } : {}),
      })
    }

    // A landing can complete a tower without absorbing an adjacent band.
    for (const id of freshLevelByCubeId.keys()) {
      const tower = this.cubes[id]
      if (!tower?.active || tower.height < 8) continue
      const promotion = this.promoteStackIfReady(tower)
      if (promotion) merges.push({
        cubeId: id, matchingCubeIds: [], matchingBands: [], points: 0,
        stackHeight: promotion.sourceHeight, promotion,
      })
    }
    return merges
  }

  resolveSpawnMatch(cubeId: number): MergeResult | null {
    const cube = this.cubes[cubeId]
    if (!cube?.active) return null

    const matchingCubeIds = this.connectedMatchesFrom(cube)
    if (matchingCubeIds.length === 0) return null
    const matchingBands = this.matchBandsFor(matchingCubeIds)
    const merge = this.absorbMatch(cube, matchingBands)
    return {
      cubeId,
      matchingCubeIds,
      matchingBands,
      points: merge.points,
      stackHeight: merge.stackHeight,
      ...(merge.promotion ? { promotion: merge.promotion } : {}),
    }
  }

  resolveCascadeMatches(
    seedCubeIds: number[],
    ignoredCubeIds: number[] = [],
  ): MergeResult[] {
    const ignoredSet = new Set(ignoredCubeIds)
    const visited = new Set<number>()
    const plans: Array<{
      cubeId: number
      matchingCubeIds: number[]
      matchingBands: MatchBand[]
    }> = []

    for (const seedCubeId of [...new Set(seedCubeIds)]) {
      const origin = this.cubes[seedCubeId]
      if (!origin?.active || ignoredSet.has(origin.id) || visited.has(origin.id)) continue

      const matchingCubeIds = this.connectedMatchesFrom(origin, ignoredSet)
      visited.add(origin.id)
      for (const matchingCubeId of matchingCubeIds) visited.add(matchingCubeId)
      if (matchingCubeIds.length === 0) continue

      plans.push({
        cubeId: origin.id,
        matchingCubeIds,
        matchingBands: this.matchBandsFor(matchingCubeIds),
      })
    }

    const merges: MergeResult[] = []
    for (const plan of plans) {
      const cube = this.cubes[plan.cubeId]
      if (!cube?.active) continue
      const merge = this.absorbMatch(cube, plan.matchingBands)
      merges.push({
        cubeId: plan.cubeId,
        matchingCubeIds: plan.matchingCubeIds,
        matchingBands: plan.matchingBands,
        points: merge.points,
        stackHeight: merge.stackHeight,
        ...(merge.promotion ? { promotion: merge.promotion } : {}),
      })
    }

    return merges
  }

  private exposedBandsOverlap(
    first: CubeState,
    second: CubeState,
  ): boolean {
    return Math.max(topBandStartOf(first), topBandStartOf(second))
      < Math.min(first.height, second.height)
  }

  private absorbMatch(cube: CubeState, bands: MatchBand[]): {
    points: number
    stackHeight: number
    promotion?: PromotionResult
  } {
    const absorbedLayers = this.takeMatchBands(bands)
    const points = this.mergePoints(absorbedLayers.length)
    cube.stackLayers.push(...absorbedLayers)
    cube.height = 1 + cube.stackLayers.length
    this.score += points
    const promotion = this.promoteStackIfReady(cube)
    return {
      points,
      stackHeight: promotion?.sourceHeight ?? cube.height,
      ...(promotion ? { promotion } : {}),
    }
  }

  /**
   * A first-rank promotion consumes eight cubes, then preserves every overflow
   * layer by ejecting it to the closest clear cell. The board grows forever, so
   * this always has a legal destination and never needs to delete a cube.
   */
  protected promoteStackIfReady(cube: CubeState): PromotionResult | undefined {
    if (cubeSize(cube) !== 1 || cube.height < 8 || !isMonochromeStack(cube)) return undefined

    const sourceHeight = cube.height
    const layers = [
      { faces: { ...cube.faces }, initialTurns: [...cube.initialTurns] },
      ...cube.stackLayers.map((layer) => ({
        faces: { ...layer.faces }, initialTurns: [...layer.initialTurns],
      })),
    ]
    const overflowLayers = layers.slice(8)
    const preSnapRow = cube.row
    const preSnapColumn = cube.column
    // All rank-one large cubes share the same two-cell lattice. A large cube rolls
    // in two-cell steps, so anchoring it on an even origin guarantees it can line up
    // with any other promoted cube instead of being stranded on the opposite parity.
    cube.row = Math.floor(cube.row / 2) * 2
    cube.column = Math.floor(cube.column / 2) * 2
    cube.faces = { ...layers[0]!.faces }
    cube.initialTurns = [...layers[0]!.initialTurns]
    cube.height = 1
    cube.stackLayers = []
    cube.size = 2

    const displacedCubeIds: number[] = []
    for (const candidate of this.cubes) {
      if (!candidate.active || candidate.id === cube.id) continue
      if (!this.footprintsOverlap(cube.row, cube.column, cubeSize(cube), candidate)) continue
      this.moveToNearestFreeCell(candidate, cube.row, cube.column)
      displacedCubeIds.push(candidate.id)
    }

    for (const layer of overflowLayers) {
      const overflow = this.reuseInactiveCube(layer.faces, layer.initialTurns, cube.row, cube.column)
      this.moveToNearestFreeCell(overflow, cube.row, cube.column)
      displacedCubeIds.push(overflow.id)
    }

    return {
      cubeId: cube.id,
      size: cubeSize(cube),
      sourceHeight,
      preSnapRow,
      preSnapColumn,
      displacedCubeIds,
    }
  }

  private rollLargeCube(cube: CubeState, direction: FlipDirection): FlipResult {
    const offset = DIRECTION_OFFSETS[direction]
    const travel = cubeSize(cube)
    const targetRow = cube.row + offset.row * travel
    const targetColumn = cube.column + offset.column * travel
    const rolledFaces = rotateFaces(cube.faces, direction)
    const occupying = this.cubes.filter((candidate) => candidate.active
      && candidate.id !== cube.id
      && this.footprintsOverlap(targetRow, targetColumn, cubeSize(cube), candidate))
    const compatibleLargeCubes = occupying.filter((candidate) => cubeSize(candidate) === cubeSize(cube)
      && exposedColorOf(candidate) === exposedColorOf({ ...cube, faces: rolledFaces }))

    // A full-size cube directly in the roll destination is the natural stack gesture.
    // Permit it only when every occupied cell belongs to a compatible large cube; all
    // other collisions still block the roll.
    if (occupying.length > 0 && compatibleLargeCubes.length !== occupying.length) {
      return {
        cubeId: cube.id,
        action: 'roll',
        moved: false,
        blockedBy: 'occupied',
        matchingCubeIds: [],
        matchingBands: [],
        points: 0,
        stackHeight: cube.height,
        toppledCubeIds: [],
        toppleLandings: [],
        anchoredCubeIds: [],
        retainedHeight: 0,
        spilled: false,
      }
    }
    cube.faces = rolledFaces
    cube.initialTurns.push(direction)
    cube.row = targetRow
    cube.column = targetColumn
    this.moves += 1
    const matchingCubeIds = this.connectedLargeMatchesFrom(cube)
    const matchingBands = matchingCubeIds.map((cubeId) => ({ cubeId, fromLevel: 0 }))
    const absorbedLargeLayers = this.takeLargeMatchStacks(matchingCubeIds)
    const points = absorbedLargeLayers.length * cubeSize(cube) ** 3 * 100
    cube.stackLayers.push(...absorbedLargeLayers)
    cube.height = 1 + cube.stackLayers.length
    this.score += points
    const spawnedCubeId = this.maybeSpawnCube()
    return {
      cubeId: cube.id,
      action: 'roll',
      moved: true,
      matchingCubeIds,
      matchingBands,
      points,
      stackHeight: cube.height,
      toppledCubeIds: [],
      toppleLandings: [],
      anchoredCubeIds: [],
      retainedHeight: 0,
      spilled: false,
      ...(spawnedCubeId === null ? {} : { spawnedCubeId }),
    }
  }

  private toppleLargeStack(cube: CubeState, direction: FlipDirection): FlipResult {
    const size = cubeSize(cube)
    const offset = DIRECTION_OFFSETS[direction]
    const height = cube.height
    const layers = [
      { faces: { ...cube.faces }, initialTurns: [...cube.initialTurns] },
      ...cube.stackLayers.map((layer) => ({
        faces: { ...layer.faces }, initialTurns: [...layer.initialTurns],
      })),
    ]
    const targets = layers.map((_, index) => ({
      row: cube.row + offset.row * size * (index + 1),
      column: cube.column + offset.column * size * (index + 1),
    }))
    const blocked = this.cubes.some((candidate) => candidate.active
      && candidate.id !== cube.id
      && cubeSize(candidate) > 1
      && targets.some((target) => this.footprintsOverlap(target.row, target.column, size, candidate)))
    if (blocked) {
      return {
        cubeId: cube.id, action: 'topple', moved: false, blockedBy: 'topple-space',
        matchingCubeIds: [], matchingBands: [], points: 0, stackHeight: height,
        toppledCubeIds: [], toppleLandings: [], anchoredCubeIds: [], retainedHeight: height, spilled: false,
      }
    }

    cube.active = false
    const landed: CubeState[] = layers.map((layer, index) => {
      const target = targets[index]!
      const rotated = {
        faces: rotateFaces(layer.faces, direction),
        initialTurns: [...layer.initialTurns, direction],
      }
      const piece = index === 0
        ? cube
        : this.reuseInactiveLargeCube(size, rotated.faces, rotated.initialTurns, target.row, target.column)
      piece.active = true
      piece.row = target.row
      piece.column = target.column
      piece.faces = rotated.faces
      piece.initialTurns = rotated.initialTurns
      piece.height = 1
      piece.size = size
      piece.stackLayers = []
      return piece
    })
    const displacedCubeIds: number[] = []
    for (const candidate of this.cubes) {
      if (!candidate.active || cubeSize(candidate) > 1 || landed.some((piece) => piece.id === candidate.id)) continue
      const overlapsLanding = landed.some((piece) => this.footprintsOverlap(piece.row, piece.column, size, candidate))
      if (!overlapsLanding) continue
      this.moveToNearestFreeCell(candidate, candidate.row, candidate.column)
      displacedCubeIds.push(candidate.id)
    }
    const toppleLandings = landed.map((piece) => ({
      targetCubeId: piece.id, row: piece.row, column: piece.column, targetLevel: 0,
    }))
    this.moves += 1
    const spawnedCubeId = this.maybeSpawnCube()
    return {
      cubeId: cube.id, action: 'topple', moved: true, matchingCubeIds: [], matchingBands: [], points: 0,
      stackHeight: height, toppledCubeIds: landed.map((piece) => piece.id), toppleLandings,
      anchoredCubeIds: [], retainedHeight: 0, spilled: false, displacedCubeIds,
      ...(spawnedCubeId === null ? {} : { spawnedCubeId }),
    }
  }

  private topple(cube: CubeState, direction: FlipDirection, level?: number): FlipResult {
    const height = cube.height
    const offset = DIRECTION_OFFSETS[direction]
    const allLayers = [
      { faces: { ...cube.faces }, initialTurns: [...cube.initialTurns] },
      ...cube.stackLayers.map((layer) => ({
        faces: { ...layer.faces },
        initialTurns: [...layer.initialTurns],
      })),
    ]
    const topColor = allLayers[allLayers.length - 1]?.faces.top
    let colorBoundary = height - 1
    while (colorBoundary > 0
      && allLayers[colorBoundary - 1]?.faces.top === topColor) {
      colorBoundary -= 1
    }
    const maximumFallingHeight = height - (level ?? colorBoundary)
    const terrainHeights = new Map<string, number>()
    for (const candidate of this.cubes) {
      if (!candidate.active || candidate.id === cube.id) continue
      for (const cell of this.footprintCells(candidate.row, candidate.column, cubeSize(candidate))) {
        terrainHeights.set(
          `${cell.row},${cell.column}`,
          cubeSize(candidate) > 1 ? Number.MAX_SAFE_INTEGER : this.collisionHeight(candidate),
        )
      }
    }
    const cellAt = (step: number) => ({
      row: cube.row + offset.row * step,
      column: cube.column + offset.column * step,
    })
    const folded: ReturnType<typeof cellAt>[] = []
    let fallingHeight = 0
    if (level !== undefined) {
      // Each vertical link left in the tower raises the next pivot one level.
      // Once the first cube clears its neighbor, the rest can always stack.
      let step = 1
      let pivot = level
      for (let i = 0; i < maximumFallingHeight; i++) {
        const next = cellAt(step)
        const { row, column } = next
        const inside = this.allowsToppleCell(row, column)
        const support = terrainHeights.get(`${row},${column}`) ?? (this.allowsCell(row, column) ? 0 : 1)
        // The lead cube needs clearance. Trailing cubes can tip onto a one-level obstacle.
        const reach = pivot + (step > 1 ? 1 : 0)
        if (inside && support <= reach) {
          folded.push(next)
          step++
        } else if (step > 1) {
          folded.push(cellAt(step - 1))
          pivot++
        } else break
      }
      fallingHeight = folded.length
    } else for (let candidateHeight = maximumFallingHeight; candidateHeight > 0; candidateHeight -= 1) {
      const hingeHeight = height - candidateHeight
      const canReachEveryCell = Array.from({ length: candidateHeight }, (_, index) => {
        const row = cube.row + offset.row * (index + 1)
        const column = cube.column + offset.column * (index + 1)
        const allowed = this.allowsToppleCell(row, column)
        return allowed && (terrainHeights.get(`${row},${column}`) ?? 0) <= hingeHeight
      }).every(Boolean)
      if (canReachEveryCell) {
        fallingHeight = candidateHeight
        break
      }
    }
    const retainedHeight = height - fallingHeight

    if (fallingHeight === 0) {
      return {
        cubeId: cube.id,
        action: 'topple',
        moved: false,
        blockedBy: 'topple-space',
        matchingCubeIds: [],
        matchingBands: [],
        points: 0,
        stackHeight: height,
        toppledCubeIds: [],
        toppleLandings: [],
        anchoredCubeIds: [],
        retainedHeight,
        spilled: false,
      }
    }

    const intendedCells = level === undefined
      ? Array.from({ length: fallingHeight }, (_, index) => cellAt(index + 1))
      : folded
    const movingLayers = allLayers.slice(retainedHeight)
    const stationaryLayers = allLayers.slice(0, retainedHeight)
    const anchoredCubeIds = [...new Set(intendedCells.flatMap(({ row, column }) => this.cubes.find(
      (candidate) => candidate.active
        && candidate.id !== cube.id
        && candidate.row === row
        && candidate.column === column,
    )?.id ?? []))]
    const reusableCubes = [
      ...(stationaryLayers.length === 0 ? [cube] : []),
      ...this.cubes.filter((candidate) => !candidate.active),
    ]
    const toppleLandings: ToppleLanding[] = []
    if (stationaryLayers.length === 0) {
      cube.active = false
    } else {
      const baseLayer = stationaryLayers[0]
      if (baseLayer) {
        cube.active = true
        cube.height = stationaryLayers.length
        cube.faces = baseLayer.faces
        cube.initialTurns = baseLayer.initialTurns
        cube.stackLayers = stationaryLayers.slice(1)
      }
    }

    movingLayers.forEach((layer, index) => {
      const target = intendedCells[index]
      if (!target || !layer) return
      // A folded section rocks back upright, preserving the orientation of its symbols.
      const sameTile = (other?: typeof target) => other?.row === target.row && other.column === target.column
      const upright = level !== undefined &&
        (sameTile(intendedCells[index - 1]) || sameTile(intendedCells[index + 1]))
      const rotatedLayer = upright ? layer : {
        faces: rotateFaces(layer.faces, direction),
        initialTurns: [...layer.initialTurns, direction],
      }
      const existingTarget = this.cubeCoveringCell(target.row, target.column)

      if (existingTarget) {
        const targetLevel = existingTarget.height
        existingTarget.stackLayers.push(rotatedLayer)
        existingTarget.height = 1 + existingTarget.stackLayers.length
        toppleLandings.push({
          targetCubeId: existingTarget.id,
          row: target.row,
          column: target.column,
          targetLevel,
        })
        return
      }

      let toppledCube = reusableCubes.shift()
      if (!toppledCube) {
        toppledCube = {
          id: this.cubes.length,
          row: target.row,
          column: target.column,
          faces: rotatedLayer.faces,
          initialTurns: rotatedLayer.initialTurns,
          height: 1,
          size: 1,
          active: true,
          stackLayers: [],
        }
        this.cubes.push(toppledCube)
      } else {
        toppledCube.active = true
        toppledCube.height = 1
        toppledCube.size = 1
        toppledCube.row = target.row
        toppledCube.column = target.column
        toppledCube.faces = rotatedLayer.faces
        toppledCube.initialTurns = rotatedLayer.initialTurns
        toppledCube.stackLayers = []
      }
      toppleLandings.push({
        targetCubeId: toppledCube.id,
        row: target.row,
        column: target.column,
        targetLevel: 0,
      })
    })
    const landedCubeIds = [...new Set(toppleLandings.map((landing) => landing.targetCubeId))]
    this.moves += 1
    const spawnedCubeId = this.maybeSpawnCube()
    this.gameOver = false

    return {
      cubeId: cube.id,
      action: 'topple',
      moved: true,
      matchingCubeIds: [],
      matchingBands: [],
      points: 0,
      stackHeight: height,
      toppledCubeIds: landedCubeIds,
      ...(level === undefined ? {} : { pivotDirection: direction }),
      toppleLandings,
      anchoredCubeIds,
      retainedHeight,
      spilled: fallingHeight < maximumFallingHeight,
      ...(spawnedCubeId === null ? {} : { spawnedCubeId }),
    }
  }

  protected maybeSpawnCube(): number | null {
    if (this.moves % RISE_INTERVAL !== 0) return null

    const frontier = new Map<string, { row: number; column: number }>()
    for (const cube of this.cubes) {
      if (!cube.active) continue
      for (const cell of this.footprintCells(cube.row, cube.column, cubeSize(cube))) {
        for (const offset of Object.values(DIRECTION_OFFSETS)) {
          const row = cell.row + offset.row
          const column = cell.column + offset.column
          if (!this.cubeCoveringCell(row, column)) {
            frontier.set(`${row},${column}`, { row, column })
          }
        }
      }
    }
    const emptyCells = [...frontier.values()]
    const target = emptyCells[Math.floor(this.random() * emptyCells.length)]
    if (!target) return null

    const color = randomFaceId(this.random)
    const cube: CubeState = {
      id: this.cubes.length,
      row: target.row,
      column: target.column,
      faces: solidFaces(color),
      initialTurns: [],
      height: 1,
      active: true,
      stackLayers: [],
    }
    this.cubes.push(cube)
    return cube.id
  }

  private neighborsOf(cube: CubeState): CubeState[] {
    if (this.isCovered(cube)) return []
    return this.cubes.filter((candidate) => {
      if (!candidate.active) return false
      return !this.isCovered(candidate) && candidate.id !== cube.id && this.footprintsTouch(cube, candidate)
    })
  }

  private matchBandsFor(cubeIds: number[]): MatchBand[] {
    return cubeIds.flatMap((cubeId) => {
      const cube = this.cubes[cubeId]
      return cube?.active ? [{ cubeId, fromLevel: topBandStartOf(cube) }] : []
    })
  }

  private takeMatchBands(bands: MatchBand[]): Array<{
    faces: CubeFaces
    initialTurns: FlipDirection[]
  }> {
    return bands.flatMap(({ cubeId, fromLevel }) => {
      const cube = this.cubes[cubeId]
      if (!cube?.active) return []
      const allLayers = [
        { faces: { ...cube.faces }, initialTurns: [...cube.initialTurns] },
        ...cube.stackLayers.map((layer) => ({
          faces: { ...layer.faces },
          initialTurns: [...layer.initialTurns],
        })),
      ]
      const extracted = allLayers.slice(fromLevel)
      if (fromLevel === 0) {
        cube.active = false
      } else {
        cube.height = fromLevel
        cube.stackLayers = cube.stackLayers.slice(0, fromLevel - 1)
      }
      return extracted
    })
  }

  private connectedMatchesFrom(
    origin: CubeState,
    excluded = new Set<number>(),
  ): number[] {
    if (cubeSize(origin) > 1) return []
    const matchingCubeIds: number[] = []
    const visited = new Set<number>([origin.id])
    const frontier: CubeState[] = [origin]
    const originColor = exposedColorOf(origin)

    while (frontier.length > 0) {
      const current = frontier.shift()
      if (!current) continue
      const currentBandStart = topBandStartOf(current)

      for (const neighbor of this.neighborsOf(current)) {
        const neighborBandStart = topBandStartOf(neighbor)
        const bandsShareLevel = Math.max(currentBandStart, neighborBandStart)
          < Math.min(current.height, neighbor.height)
        if (excluded.has(neighbor.id)
          || visited.has(neighbor.id)
          || cubeSize(neighbor) !== cubeSize(origin)
          || exposedColorOf(neighbor) !== originColor
          || !bandsShareLevel) {
          continue
        }

        visited.add(neighbor.id)
        matchingCubeIds.push(neighbor.id)
        frontier.push(neighbor)
      }
    }

    return matchingCubeIds
  }

  private connectedLargeMatchesFrom(origin: CubeState): number[] {
    const matchingCubeIds: number[] = []
    const visited = new Set<number>([origin.id])
    const frontier: CubeState[] = [origin]
    const color = exposedColorOf(origin)
    while (frontier.length > 0) {
      const current = frontier.shift()
      if (!current) continue
      for (const neighbor of this.cubes) {
        if (visited.has(neighbor.id)
          || !neighbor.active
          || cubeSize(neighbor) !== cubeSize(origin)
          || exposedColorOf(neighbor) !== color
          || (!this.footprintsTouch(current, neighbor)
            && !this.footprintsOverlap(current.row, current.column, cubeSize(current), neighbor))) continue
        visited.add(neighbor.id)
        matchingCubeIds.push(neighbor.id)
        frontier.push(neighbor)
      }
    }
    return matchingCubeIds
  }

  private takeLargeMatchStacks(cubeIds: readonly number[]): Array<{
    faces: CubeFaces
    initialTurns: FlipDirection[]
  }> {
    return cubeIds.flatMap((cubeId) => {
      const cube = this.cubes[cubeId]
      if (!cube?.active) return []
      cube.active = false
      return [
        { faces: { ...cube.faces }, initialTurns: [...cube.initialTurns] },
        ...cube.stackLayers.map((layer) => ({
          faces: { ...layer.faces }, initialTurns: [...layer.initialTurns],
        })),
      ]
    })
  }

  private footprintCells(row: number, column: number, size: number): Array<{ row: number; column: number }> {
    return Array.from({ length: size * size }, (_, index) => ({
      row: row + Math.floor(index / size),
      column: column + (index % size),
    }))
  }

  private footprintsOverlap(row: number, column: number, size: number, other: CubeState): boolean {
    const otherSize = cubeSize(other)
    return row < other.row + otherSize
      && row + size > other.row
      && column < other.column + otherSize
      && column + size > other.column
  }

  private footprintsTouch(first: CubeState, second: CubeState): boolean {
    const firstSize = cubeSize(first)
    const secondSize = cubeSize(second)
    const rowsOverlap = first.row < second.row + secondSize && first.row + firstSize > second.row
    const columnsOverlap = first.column < second.column + secondSize
      && first.column + firstSize > second.column
    const verticalTouch = (first.row + firstSize === second.row || second.row + secondSize === first.row)
      && columnsOverlap
    const horizontalTouch = (first.column + firstSize === second.column
      || second.column + secondSize === first.column) && rowsOverlap
    return verticalTouch || horizontalTouch
  }

  private cubeCoveringCell(row: number, column: number, excludedId?: number): CubeState | undefined {
    return this.cubes.find((candidate) => candidate.active
      && candidate.id !== excludedId
      && row >= candidate.row
      && row < candidate.row + cubeSize(candidate)
      && column >= candidate.column
      && column < candidate.column + cubeSize(candidate))
  }

  private isFootprintOccupied(row: number, column: number, size: number, excludedId?: number): boolean {
    return this.cubes.some((candidate) => candidate.active
      && candidate.id !== excludedId
      && this.footprintsOverlap(row, column, size, candidate))
  }

  private moveToNearestFreeCell(cube: CubeState, fromRow: number, fromColumn: number): void {
    const size = cubeSize(cube)
    for (let distance = 1; distance < 128; distance += 1) {
      const candidates: Array<{ row: number; column: number }> = []
      for (let rowOffset = -distance; rowOffset <= distance; rowOffset += 1) {
        const columnOffset = distance - Math.abs(rowOffset)
        candidates.push({ row: fromRow + rowOffset, column: fromColumn + columnOffset })
        if (columnOffset > 0) candidates.push({ row: fromRow + rowOffset, column: fromColumn - columnOffset })
      }
      candidates.sort((first, second) => first.row - second.row || first.column - second.column)
      const target = candidates.find(({ row, column }) => !this.isFootprintOccupied(row, column, size, cube.id))
      if (!target) continue
      cube.row = target.row
      cube.column = target.column
      return
    }
  }

  protected reuseInactiveCube(
    faces: CubeFaces,
    initialTurns: FlipDirection[],
    row: number,
    column: number,
  ): CubeState {
    const cube = this.cubes.find((candidate) => !candidate.active)
    if (cube) {
      cube.active = true
      cube.row = row
      cube.column = column
      cube.faces = { ...faces }
      cube.initialTurns = [...initialTurns]
      cube.height = 1
      cube.size = 1
      cube.stackLayers = []
      return cube
    }
    const created: CubeState = {
      id: this.cubes.length,
      row,
      column,
      faces: { ...faces },
      initialTurns: [...initialTurns],
      height: 1,
      size: 1,
      active: true,
      stackLayers: [],
    }
    this.cubes.push(created)
    return created
  }

  private reuseInactiveLargeCube(
    size: number,
    faces: CubeFaces,
    initialTurns: FlipDirection[],
    row: number,
    column: number,
  ): CubeState {
    const cube = this.cubes.find((candidate) => !candidate.active)
    if (cube) {
      cube.active = true
      cube.row = row
      cube.column = column
      cube.faces = { ...faces }
      cube.initialTurns = [...initialTurns]
      cube.height = 1
      cube.size = size
      cube.stackLayers = []
      return cube
    }
    const created: CubeState = {
      id: this.cubes.length,
      row,
      column,
      faces: { ...faces },
      initialTurns: [...initialTurns],
      height: 1,
      size,
      active: true,
      stackLayers: [],
    }
    this.cubes.push(created)
    return created
  }
}
