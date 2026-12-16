import { describe, expect, it } from 'vitest'
import type { CubeFaces, CubeState, FaceId } from './gameState'
import { CubeFlipGame, exposedColorOf, topBandStartOf } from './gameState'

function faces(color: FaceId): CubeFaces {
  return {
    top: color,
    bottom: color,
    north: color,
    south: color,
    east: color,
    west: color,
  }
}

function cube(
  id: number,
  row: number,
  column: number,
  baseColor: FaceId,
  layerColors: FaceId[] = [],
): CubeState {
  return {
    id,
    row,
    column,
    faces: faces(baseColor),
    initialTurns: [],
    height: layerColors.length + 1,
    active: true,
    stackLayers: layerColors.map((color) => ({ faces: faces(color), initialTurns: [] })),
  }
}

function gameWithCubes(cubes: CubeState[]): CubeFlipGame {
  const game = new CubeFlipGame(() => 0)
  game.cubes = cubes
  return game
}

describe('CubeFlipGame matching rules', () => {
  it('merges every connected orthogonal same-color neighbor', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2),
      cube(1, 0, 2, 2),
      cube(2, 1, 1, 2),
    ])

    const result = game.flip(0, 'east')

    expect(result.moved).toBe(true)
    expect(result.matchingCubeIds).toEqual([1, 2])
    expect(result.points).toBe(200)
    expect(game.cubes[0]?.height).toBe(3)
  })

  it('uses absolute-level overlap for exposed bands', () => {
    const nonOverlapping = gameWithCubes([
      cube(0, 0, 0, 2),
      cube(1, 0, 2, 1, [2]),
    ])
    const nonMatchingResult = nonOverlapping.flip(0, 'east')
    expect(nonMatchingResult.matchingCubeIds).toEqual([])

    const overlapping = gameWithCubes([
      cube(0, 0, 0, 2),
      cube(1, 0, 2, 2, [2]),
    ])
    const matchingResult = overlapping.flip(0, 'east')
    expect(matchingResult.matchingCubeIds).toEqual([1])
    expect(topBandStartOf(overlapping.cubes[1]!)).toBe(0)
    expect(exposedColorOf(overlapping.cubes[1]!)).toBe(2)
  })

  it('topples only the contiguous top-color band of a mixed stack', () => {
    const game = gameWithCubes([cube(0, 0, 0, 1, [2])])

    const result = game.flip(0, 'east')

    expect(result.action).toBe('topple')
    expect(result.moved).toBe(true)
    expect(result.retainedHeight).toBe(1)
    expect(result.toppleLandings).toHaveLength(1)
    expect(game.cubes[0]?.height).toBe(1)
  })

  it('splits a topple when terrain blocks the full reachable band', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2, [2, 2]),
      cube(1, 0, 1, 3, [3]),
    ])

    const result = game.flip(0, 'east')

    expect(result.moved).toBe(true)
    expect(result.spilled).toBe(true)
    expect(result.retainedHeight).toBe(2)
    expect(result.toppleLandings).toHaveLength(1)
    expect(result.toppleLandings[0]?.targetCubeId).toBe(1)
    expect(result.toppleLandings[0]?.targetLevel).toBe(2)
  })

  it('lands toppled layers on an existing tower and forms a mixed stack', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2, [2]),
      cube(1, 0, 1, 1),
    ])

    const result = game.flip(0, 'east')

    expect(result.moved).toBe(true)
    expect(result.toppleLandings[0]?.targetCubeId).toBe(1)
    expect(game.cubes[1]?.height).toBe(2)
    expect(exposedColorOf(game.cubes[1]!)).toBe(2)
  })
})

describe('CubeFlipGame move and cascade boundaries', () => {
  it('spawns a cube after every successful move', () => {
    const game = gameWithCubes([cube(0, 0, 0, 2)])

    const result = game.flip(0, 'east')

    expect(result.moved).toBe(true)
    expect(result.spawnedCubeId).toBeTypeOf('number')
    const spawnedCube = game.cubes[result.spawnedCubeId ?? -1]
    expect(spawnedCube?.active).toBe(true)
  })

  it('also spawns after a successful topple', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2, [2]),
      cube(1, 0, 1, 1),
    ])

    const result = game.flip(0, 'east')

    expect(result.action).toBe('topple')
    expect(result.moved).toBe(true)
    expect(result.spawnedCubeId).toBeTypeOf('number')
    expect(game.cubes[result.spawnedCubeId ?? -1]?.active).toBe(true)
  })

  it('allows a spawned cube to anchor its own matching merge', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2),
      cube(1, 0, 1, 2),
    ])

    const merge = game.resolveSpawnMatch(1)

    expect(merge?.cubeId).toBe(1)
    expect(merge?.matchingCubeIds).toEqual([0])
    expect(merge?.points).toBe(100)
    expect(game.cubes[1]?.height).toBe(2)
  })

  it('leaves an unmatched spawn untouched until a later qualifying move', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2),
      cube(1, 0, 2, 1),
    ])
    const scoreBefore = game.score

    const merge = game.resolveSpawnMatch(1)

    expect(merge).toBeNull()
    expect(game.score).toBe(scoreBefore)
    expect(game.cubes[1]?.active).toBe(true)
  })

  it('keeps unrelated existing matches outside a scoped cascade', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2),
      cube(1, 0, 1, 2),
      cube(2, 2, 0, 3),
      cube(3, 2, 1, 3),
    ])

    const merges = game.resolveCascadeMatches([0])

    expect(merges).toHaveLength(1)
    expect(merges[0]?.matchingCubeIds).toEqual([1])
    expect(game.cubes[2]?.active).toBe(true)
    expect(game.cubes[3]?.active).toBe(true)
  })

  it('promotes a picked layer landing directly on seven and keeps the big cube playable', () => {
    const game = gameWithCubes([
      cube(0, 0, 1, 1, [1, 1, 1, 1, 1, 1, 2]),
      cube(1, 0, 2, 2, [2, 2, 2, 2, 2, 2]),
    ])
    game.level = 7
    const move = game.flip(0, 'east')
    expect(move.pivotDirection).toBe('east')
    const [merge] = game.resolveToppleMatches(move.toppleLandings, [], [0])
    expect(merge?.promotion?.sourceHeight).toBe(8)
    expect(game.cubes[1]?.size).toBe(2)
    const before = game.cubes[1]!.column
    expect(game.flip(1, 'east').moved).toBe(true)
    expect(game.cubes[1]!.column).toBe(before + 2)
  })

  it('promotes a monochrome eight-cube stack and pushes footprint blockers aside', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 2, [2, 2, 2]),
      cube(1, 0, 1, 2, [2, 2, 2]),
      cube(2, 1, 0, 4),
    ])

    const [merge] = game.resolveCascadeMatches([0])

    expect(merge?.promotion?.sourceHeight).toBe(8)
    expect(game.cubes[0]?.size).toBe(2)
    expect(game.cubes[0]?.height).toBe(1)
    expect(`${game.cubes[2]?.row},${game.cubes[2]?.column}`).not.toBe('1,0')
  })

  it('snaps each promoted large cube to the two-cell lattice', () => {
    const game = gameWithCubes([
      cube(0, 1, 1, 2, [2, 2, 2]),
      cube(1, 1, 2, 2, [2, 2, 2]),
    ])

    const [merge] = game.resolveCascadeMatches([0])

    expect(merge?.promotion?.size).toBe(2)
    expect(merge?.promotion?.preSnapRow).toBe(1)
    expect(merge?.promotion?.preSnapColumn).toBe(1)
    expect(game.cubes[0]?.row).toBe(0)
    expect(game.cubes[0]?.column).toBe(0)
  })

  it('keeps every overflow cube when a promotion is larger than eight', () => {
    const game = gameWithCubes([
      cube(0, 0, 0, 1, [1, 1, 1, 1]),
      cube(1, 0, 1, 1, [1, 1, 1, 1]),
    ])

    const [merge] = game.resolveCascadeMatches([0])

    expect(merge?.promotion?.sourceHeight).toBe(10)
    expect(game.cubes.filter((cubeState) => cubeState.active)).toHaveLength(3)
    expect(game.cubes[0]?.size).toBe(2)
  })

  it('moves a promoted cube by its full two-cell footprint', () => {
    const largeCube = cube(0, 0, 0, 3)
    largeCube.size = 2
    const game = gameWithCubes([largeCube])

    const result = game.flip(0, 'east')

    expect(result.moved).toBe(true)
    expect(game.cubes[0]?.column).toBe(2)
  })

  it('stacks touching large cubes of the same color', () => {
    const first = cube(0, 0, 0, 3)
    first.size = 2
    const second = cube(1, 0, 4, 3)
    second.size = 2
    const game = gameWithCubes([first, second])

    const result = game.flip(0, 'east')

    expect(result.matchingCubeIds).toEqual([1])
    expect(game.cubes[0]?.height).toBe(2)
    expect(game.cubes[1]?.active).toBe(false)
    expect(result.points).toBe(800)
  })

  it('stacks a large cube rolled directly into a compatible large cube', () => {
    const first = cube(0, 0, 0, 3)
    first.size = 2
    const second = cube(1, 0, 2, 3)
    second.size = 2
    const game = gameWithCubes([first, second])

    const result = game.flip(0, 'east')

    expect(result.moved).toBe(true)
    expect(result.matchingCubeIds).toEqual([1])
    expect(game.cubes[0]?.column).toBe(2)
    expect(game.cubes[0]?.height).toBe(2)
    expect(game.cubes[1]?.active).toBe(false)
  })

  it('keeps large-cube positions coherent through merge, collapse, and re-merge', () => {
    const first = cube(0, 0, 0, 3)
    first.size = 2
    const second = cube(1, 0, 2, 3)
    second.size = 2
    const game = gameWithCubes([first, second])

    const merged = game.flip(0, 'east')
    if (merged.spawnedCubeId !== undefined) game.cubes[merged.spawnedCubeId]!.active = false
    const collapsed = game.flip(0, 'east')
    if (collapsed.spawnedCubeId !== undefined) game.cubes[collapsed.spawnedCubeId]!.active = false
    const largePieces = game.cubes
      .filter((cubeState) => cubeState.active && cubeState.size === 2)
      .map((cubeState) => cubeState.column)
      .sort((firstColumn, secondColumn) => firstColumn - secondColumn)

    expect(collapsed.action).toBe('topple')
    expect(largePieces).toEqual([4, 6])

    const remerged = game.flip(0, 'east')

    expect(remerged.moved).toBe(true)
    expect(remerged.matchingCubeIds).toEqual([1])
    expect(game.cubes[0]?.column).toBe(6)
    expect(game.cubes[0]?.height).toBe(2)
    expect(game.cubes[1]?.active).toBe(false)
  })

  it('resets a reused large cube to size one when a small stack collapses', () => {
    const smallStack = cube(0, 1, 0, 2, [2])
    const inactiveLargeCube = cube(1, 0, 0, 3)
    inactiveLargeCube.size = 2
    inactiveLargeCube.active = false
    const game = gameWithCubes([smallStack, inactiveLargeCube])

    const result = game.flip(0, 'east')

    expect(result.action).toBe('topple')
    expect(game.cubes[0]?.size ?? 1).toBe(1)
    expect(game.cubes[1]?.active).toBe(true)
    expect(game.cubes[1]?.size ?? 1).toBe(1)
  })

  it('topples a large-cube stack and pushes small cubes out of its landing footprint', () => {
    const largeStack = cube(0, 0, 0, 2, [2])
    largeStack.size = 2
    const smallBlocker = cube(1, 0, 2, 5)
    const game = gameWithCubes([largeStack, smallBlocker])

    const result = game.flip(0, 'east')
    const largePieces = game.cubes.filter((cubeState) => cubeState.active && cubeState.size === 2)

    expect(result.action).toBe('topple')
    expect(result.moved).toBe(true)
    expect(largePieces.map((cubeState) => cubeState.column).sort()).toEqual([2, 4])
    expect(`${game.cubes[1]?.row},${game.cubes[1]?.column}`).not.toBe('0,2')
  })
})
