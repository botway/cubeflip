import { solidFaces } from '../simulation/gameState'
import { expect, test } from 'vitest'
import { Terrain } from './Terrain'
import { SIZE } from './Overflow'
import { GLASS_BONUS } from './Glass'

test('random layouts keep the footprint and offer an opening ground glass shatter', () => {
  let seed = 41
  const game = new Terrain(() => (seed = seed * 16807 % 2147483647) / 2147483647)
  const directions = [[-1, 0, 'north'], [1, 0, 'south'], [0, -1, 'west'], [0, 1, 'east']] as const
  for (let i = 0; i < 100; i++) {
    game.reset()
    expect(game.empty).toBe(20)
    const towers = game.cubes.filter(c => c.height === 2)
    expect(towers.length).toBeGreaterThanOrEqual(4)
    expect(towers.length).toBeLessThanOrEqual(6)
    expect(towers.every(c => c.stackLayers.length === 1)).toBe(true)
    const tall = [...game.blocks].filter(cell => game.glassLevel(cell) === 1)
    expect(tall).toHaveLength(2)
    for (const c of towers) expect(c.stackLayers[0].faces.top).not.toBe(c.faces.top)
    for (const cell of tall) {
      const base = game.cubes.find(c => c.row * SIZE + c.column === cell)!
      expect(game.flip(base.id, 'east').moved).toBe(false)
    }
    const options = towers.flatMap(c => directions.map(([dr, dc, direction]) => ({
      c, direction, row: c.row + dr, col: c.column + dc,
    })))
    const move = options.find(m => m.col >= 0 && m.col < SIZE && game.blocks.has(m.row * SIZE + m.col) && !tall.includes(m.row * SIZE + m.col))!
    game.level = 1
    const result = game.flip(move.c.id, move.direction)
    expect(result.moved).toBe(true)
    const hit = result.toppleLandings.find(l => l.row === move.row && l.column === move.col)!
    expect(hit.targetLevel).toBe(0)
    expect(game.cubes[hit.targetCubeId].height).toBe(1)
    game.breakGlass(hit)
    game.breakGlass(hit)
    expect(game.score).toBe(GLASS_BONUS)
    expect(game.blocks.size).toBe(3)
  }
})

function fullBoard() {
  const game = new Terrain(() => 0)
  game.blocks.clear()
  game.cubes = Array.from({ length: SIZE * SIZE }, (_, id) => ({
    row: Math.floor(id / SIZE), column: id % SIZE, id, active: true,
    height: 1, faces: solidFaces(1), initialTurns: [], stackLayers: [],
  }))
  return game
}

test('a full floor allows an upper flip and only a flat grid ends the run', () => {
  const game = fullBoard()
  expect(game.empty).toBe(0)
  const color = game.next[0]
  expect(game.spawn()).toBe(0)
  expect(game.cubes[0].stackLayers[0].faces.top).toBe(color)
  game.finishTurn()
  expect(game.gameOver).toBe(false)
  expect(game.movable).toBe(1)
  game.level = 1
  const result = game.flip(0, 'east')
  expect(result.moved).toBe(true)
  expect(result.toppleLandings[0].targetLevel).toBe(1)
  expect(game.cubes[1].height).toBe(2)
  expect(game.spawn()).toBe(0)
  expect(game.spawn()).toBe(2)
  for (let i = 3; i < SIZE * SIZE; i++) game.spawn()
  game.finishTurn()
  expect(game.movable).toBe(0)
  expect(game.gameOver).toBe(true)
})

test('glass caps a tall stack, excludes it from spawns and breaks on upper impact', () => {
  const game = fullBoard()
  game.spawn()
  game.moves = 4
  game.finishTurn()
  expect(game.glassLevel(0)).toBe(2)
  expect(game.empty).toBe(0)
  expect(game.gameOver).toBe(true)
  game.gameOver = false
  game.moves++
  expect(game.flip(0, 'east').moved).toBe(false)
  for (let i = 1; i < SIZE * SIZE; i++) expect(game.spawn()).toBe(i)
  expect(game.spawn()).toBe(1)
  game.finishTurn()
  game.level = 2
  expect(game.flip(1, 'west').moved).toBe(false)
  expect(game.blocks.has(0)).toBe(true)
  expect(game.cubes[0].height).toBe(2)
  game.cubes[1].stackLayers.push({ faces: solidFaces(2), initialTurns: [] })
  game.cubes[1].height++
  game.level = 3
  const result = game.flip(1, 'west')
  expect(result.toppleLandings[0].targetLevel).toBe(2)
  game.resolveToppleMatches(result.toppleLandings)
  expect(game.blocks.has(0)).toBe(false)
})

test('a newly filled upper layer can match an adjacent exposed color', () => {
  const game = fullBoard()
  game.spawn()
  const id = game.spawn()!
  const match = game.resolveSpawnMatch(id)
  expect(match?.stackHeight).toBe(3)
  expect(game.cubes[0].height).toBe(1)
})

test('a same-level glass cap blocks the last sideways move', () => {
  const game = fullBoard()
  game.moves = 4
  game.finishTurn()
  expect(game.glassLevel(0)).toBe(1)
  for (const c of game.cubes.slice(1)) {
    c.stackLayers.push({ faces: solidFaces(2), initialTurns: [] })
    c.height = 2
  }
  game.gameOver = false
  game.moves++
  expect(game.movable).toBe(0)
  for (const level of [1, undefined]) {
    game.level = level
    expect(game.flip(1, 'west').moved).toBe(false)
  }
  expect(game.moves).toBe(5)
  expect(game.blocks.has(0)).toBe(true)
  game.finishTurn()
  expect(game.gameOver).toBe(true)
})
