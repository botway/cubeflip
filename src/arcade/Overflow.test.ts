import { Glass } from './Glass'
import { expect, test } from 'vitest'
import { blastTargets } from './Blast'
import { Overflow } from './Overflow'
import { solidFaces } from '../simulation/gameState'

function layout(...tiles: number[][]) {
  const game = new Overflow(() => 0)
  game.cubes = tiles.map(([row, column, height], id) => ({
    row, column, height, id, active: true, faces: solidFaces(0), initialTurns: [],
    stackLayers: Array.from({ length: height - 1 }, () => ({ faces: solidFaces(0), initialTurns: [] })),
  }))
  return game
}

test('edge swipes never consume a turn or spill beyond the board', () => {
  const game = layout([0,0,1], [5,4,3])
  expect(game.flip(0, 'north').moved).toBe(false)
  expect(game.flip(1, 'south').moved).toBe(false)
  expect(game.moves).toBe(0)
  expect(game.flip(1, 'east').toppleLandings.map(l => l.column)).toEqual([5])
})

test('detonation scores nearby layers including diagonals but spares distant tiles', () => {
  const game = layout([2,1,1], [2,3,7], [3,1,2], [4,2,1])
  expect(game.flip(0, 'east').points).toBe(700)
  expect(game.detonate()?.bonus).toBe(2200)
  expect(game.score).toBe(2900)
  expect(game.cubes.filter(c => c.active).map(c => c.id)).toEqual([3])
  expect(game.detonate()).toBeNull()
})

test('queue advances once and a full settled board ends the run', () => {
  const game = new Overflow()
  expect(game.empty).toBe(24)
  const queue = [...game.next]
  const id = game.spawn()!
  expect(game.cubes[id].faces.top).toBe(queue[0])
  expect(game.next.slice(0, 2)).toEqual(queue.slice(1))
  while (game.empty) game.spawn()
  game.finishTurn()
  expect(game.gameOver).toBe(true)
  game.reset()
  expect(game.gameOver).toBe(false)
  expect(game.empty).toBe(24)
})

test('a last-tile match can save a run', () => {
  const game = new Overflow(() => 0)
  while (game.empty > 1) game.spawn()
  const id = game.spawn()!
  expect(game.resolveSpawnMatch(id)).toBeTruthy()
  game.detonate()
  game.finishTurn()
  expect(game.gameOver).toBe(false)
})


test('cyan appears in the starting board and preview', () => {
  const game = new Overflow(() => .99)
  expect(game.cubes[0].faces.top).toBe(5)
  expect(game.next).toEqual([5, 5, 5])
})

test('combo matches the awarded score and excludes automatic spawns', () => {
  const game = layout([2,1,1], [2,3,1])
  game.combo = 2
  expect(game.matchCombo).toBe(3)
  expect(game.flip(0, 'east').points).toBe(300)
  game.spawn()
  expect(game.matchCombo).toBe(1)
})

test('overlapping blasts shatter each neighbor once, from its closest center', () => {
  const game = layout([1,1,8], [2,3,8], [2,2,2], [1,2,1], [4,4,1])
  const blast = game.detonate()!
  const groups = blastTargets(blast.centers, blast.ids.map(id => game.cubes[id]))
  expect(groups.map(group => group.map(c => c.id))).toEqual([[3], [2]])
})

for (const Mode of [Overflow, Glass]) {
  test(Mode.name + ' detonates when seven matching cubes on a different base gain an eighth', () => {
    const game = new Mode(() => 0)
    if (game instanceof Glass) game.blocks = new Set([3 * 6 + 3])
    game.cubes = layout([2,2,2], [2,3,8]).cubes
    for (const cube of game.cubes) cube.faces = solidFaces(1)
    expect(game.detonate()).toBeNull()
    expect(game.resolveCascadeMatches([1])[0].stackHeight).toBe(9)
    expect(game.detonate()?.centers).toHaveLength(1)
    if (game instanceof Glass) expect(game.blocks.size).toBe(0)
  })
}
