import { expect, test } from 'vitest'
import { Glass } from './Glass'
import { solidFaces } from '../simulation/gameState'

function board() {
  const game = new Glass(() => 0)
  game.blocks.clear()
  game.cubes = game.cubes.slice(0, 1)
  return game
}

test('glass appears every four turns, reserves a tile and resets with the board', () => {
  const game = board()
  expect(game.tip).toContain('Glass in 4 moves')
  game.moves = 3
  expect(game.tip).toBe('Glass next move')
  game.finishTurn()
  expect(game.blocks.size).toBe(0)
  game.moves++
  game.finishTurn()
  expect([...game.blocks]).toEqual([1])
  expect(game.tip).toContain('1 glass block')
  expect(game.empty).toBe(34)
  expect(game.cubes[game.spawn()!].column).toBe(2)
  game.reset()
  expect(game.blocks.size).toBe(4)
  expect(game.empty).toBe(20)
})

test('four starting obstacles occupy distinct free cells without replacing cubes', () => {
  const game = new Glass(() => 0)
  expect(game.cubes).toHaveLength(12)
  expect([...game.blocks]).toEqual([12, 13, 14, 15])
  expect(game.tip).toContain('4 glass blocks')
  game.moves = 4
  game.finishTurn()
  expect(game.blocks.size).toBe(5)
  game.moves = 8
  game.finishTurn()
  expect(game.blocks.size).toBe(6)
})

test('only falling layers break glass, once per landing', () => {
  const game = board()
  game.blocks.add(1)
  expect(game.flip(0, 'east').moved).toBe(false)
  game.cubes[0].height = 2
  game.cubes[0].stackLayers.push({faces: solidFaces(0), initialTurns: []})
  expect(game.moves).toBe(0)
  game.blocks.add(2)
  game.combo = 3
  const result = game.flip(0, 'east')
  expect(result.moved).toBe(true)
  expect(game.score).toBe(0)
  game.breakGlass(result.toppleLandings[0])
  expect(game.score).toBe(500)
  expect([...game.blocks]).toEqual([2])
  const merges = game.resolveToppleMatches(result.toppleLandings, [], [0])
  expect(game.blocks.size).toBe(0)
  expect(merges).toHaveLength(1)
  expect(game.score).toBe(1000 + merges[0].points)
  expect(game.empty).toBe(35)
  const next = game.flip(merges[0].cubeId, 'east')
  expect(next.toppleLandings).toHaveLength(2)
  expect(game.resolveToppleMatches(next.toppleLandings)).toEqual([])
})

test('a glass landing can build a stack tall enough to chain into a second merge', () => {
  const game = board()
  game.blocks.add(1)
  const tower = game.cubes[0]
  tower.height = 2
  tower.stackLayers = [{ faces: solidFaces(0), initialTurns: [] }]
  game.cubes.push({ ...tower, id: 1, row: 1, column: 2, faces: solidFaces(1), stackLayers: [...tower.stackLayers] })
  const result = game.flip(0, 'east')
  game.breakGlass(result.toppleLandings[0])
  const [first] = game.resolveToppleMatches(result.toppleLandings, [], [0])
  const [second] = game.resolveCascadeMatches([first.cubeId, ...first.matchingCubeIds])
  expect(second.matchingCubeIds).toEqual([1])
  expect(game.score).toBe(500 + first.points + second.points)
})

test('overlapping blasts shatter adjacent and diagonal glass once and spare distant glass', () => {
  const game = board()
  const tower = game.cubes[0]
  tower.height = 8
  tower.stackLayers = Array.from({ length: 7 }, () => ({ faces: solidFaces(0), initialTurns: [] }))
  game.cubes.push({ ...tower, id: 1, column: 2 })
  game.blocks = new Set([1, 6, 7, 9, 12])
  expect(game.detonate()?.bonus).toBe(6000)
  expect(game.score).toBe(6000)
  expect([...game.blocks]).toEqual([12])
})

test('adjacent matches leave glass intact', () => {
  const game = board()
  game.cubes.push({...game.cubes[0], id: 1, row: 2})
  game.blocks = new Set([5, 7, 11, 13, 18, 19])
  expect(game.flip(0, 'south').points).toBe(100)
  expect([...game.blocks]).toEqual([5, 7, 11, 13, 18, 19])
})

test('isolated open tiles cannot keep a run alive', () => {
  const game = board()
  game.blocks = new Set([1, 6])
  game.finishTurn()
  expect(game.empty).toBeGreaterThan(0)
  expect(game.gameOver).toBe(true)
})

test('a tower can escape a glass enclosure and still match after impact', () => {
  const game = board()
  game.blocks = new Set([1, 6])
  game.cubes[0].height = 2
  game.cubes[0].stackLayers.push({faces: solidFaces(0), initialTurns: []})
  game.finishTurn()
  expect(game.gameOver).toBe(false)
  game.cubes.push({...game.cubes[0], height: 1, stackLayers: [], id: 1, row: 1, column: 1})
  const result = game.flip(0, 'east')
  const merges = game.resolveToppleMatches(result.toppleLandings, [], [0])
  expect([...game.blocks]).toEqual([6])
  expect(merges.length).toBe(1)
  expect(game.score).toBe(500 + merges[0].points)
})
