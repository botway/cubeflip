import { expect, test, vi } from 'vitest'
import { Group, Quaternion, Vector3 } from 'three'
import { gravityMotion } from '../render/GravityMotion'
import { solidFaces } from '../simulation/gameState'
import { Glass } from './Glass'

function tower() {
  const game = new Glass(() => 0)
  game.level = 0
  game.blocks.clear()
  game.cubes.length = 1
  const base = game.cubes[0]!
  base.height = 3
  base.stackLayers = [
    { faces: solidFaces(1), initialTurns: [] },
    { faces: solidFaces(2), initialTurns: [] },
  ]
  return game
}

test('a base swipe turns the entire mixed tower in order', () => {
  const game = tower()
  const result = game.flip(0, 'south')
  expect(result.toppleLandings.map(l => l.row)).toEqual([1, 2, 3])
  expect(game.cubes.map(c => c.faces.top)).toEqual([0, 1, 2])
  expect(game.cubes.every(c => c.initialTurns.join() === 'south')).toBe(true)
})

test('a middle swipe preserves the base and settles onto uneven supports', () => {
  const game = tower()
  game.level = 1
  game.cubes.push({ ...game.cubes[0]!, id: 1, height: 1, column: 1, stackLayers: [] })
  const result = game.flip(0, 'east')
  expect(result.toppleLandings.map(l => l.targetLevel)).toEqual([1, 0])
  expect(game.cubes[0]).toMatchObject({ height: 1, column: 0, initialTurns: [] })
  expect(game.cubes[1]?.stackLayers[0]?.faces.top).toBe(1)
  expect(game.cubes[2]?.faces.top).toBe(2)
})

test('the lower red fills the gap and the upper red lands on green', () => {
  const game = tower()
  const base = game.cubes[0]!
  base.height = 2
  base.stackLayers = [{ faces: solidFaces(0), initialTurns: [] }]
  game.cubes.push({ ...base, id: 1, column: 2, height: 1, faces: solidFaces(3), stackLayers: [] })
  const result = game.flip(0, 'east')
  expect(result.toppleLandings.map(l => [l.column, l.targetLevel])).toEqual([[1, 0], [2, 1]])
  expect(game.resolveToppleMatches(result.toppleLandings)).toEqual([])
  expect(game.cubes.map(c => c.height)).toEqual([1, 2])
  expect(game.cubes[1]?.faces.top).toBe(3)
  expect(game.cubes[1]?.stackLayers[0]?.faces.top).toBe(0)
})

test('a taller obstacle forces a fold before the last cube can reach the top', () => {
  const game = tower()
  const base = game.cubes[0]!
  game.cubes.push({ ...base, id: 1, column: 2, height: 2, stackLayers: base.stackLayers.slice(0, 1) })
  const result = game.flip(0, 'east')
  expect(result.toppleLandings.map(l => [l.column, l.targetLevel])).toEqual([[1, 0], [1, 1], [2, 2]])
})

test('the last available tile catches the entire overflow in order', () => {
  const game = tower()
  game.cubes[0]!.column = 4
  const result = game.flip(0, 'east')
  expect(result.toppleLandings.map(l => [l.column, l.targetLevel])).toEqual([[5, 0], [5, 1], [5, 2]])
  expect(game.cubes[0]?.stackLayers.map(l => l.faces.top)).toEqual([1, 2])
  expect(game.moves).toBe(1)
  expect(game.flip(0, 'east').moved).toBe(false)
})

test('only the first step can block a swipe', () => {
  const game = tower()
  game.cubes[0]!.column = 4
  expect(game.flip(0, 'north').moved).toBe(false)
  game.blocks.add(10)
  expect(game.flip(0, 'south').moved).toBe(false)
  game.cubes.push({ ...game.cubes[0]!, id: 1, column: 3 })
  game.level = 1
  expect(game.flip(0, 'west').moved).toBe(false)
  expect(game.moves).toBe(0)
  expect(game.cubes[0]?.height).toBe(3)
  game.level = 2
  const result = game.flip(0, 'south')
  expect(result.toppleLandings).toHaveLength(1)
  game.resolveToppleMatches(result.toppleLandings)
  expect(game.score).toBe(500)
})

test('packed layers clear each other while turning and settle exactly on the edge tile', () => {
  const pieces = [0, 1, 2].map(i => ({
    object: new Group(), startPosition: new Vector3(0, i * .935, 0),
    targetPosition: new Vector3(1.18, i * .935, 0),
    startQuaternion: new Quaternion(),
    targetQuaternion: new Quaternion(),
  }))
  const onLand = vi.fn()
  const motion = gravityMotion(pieces, onLand)
  let peakLean = 0
  for (let frame = 1; frame <= 60; frame++) {
    motion.update((frame - 1) * motion.duration / 60, frame * motion.duration / 60)
    const rotation = pieces[0]!.object.quaternion
    peakLean = Math.max(peakLean, rotation.angleTo(new Quaternion()))
    expect(pieces[2]!.object.position.x).toBeLessThanOrEqual(1.181)
    for (let i = 1; i < pieces.length; i++) {
      const upper = pieces[i]!.object.position
      const lower = pieces[i - 1]!.object.position
      expect(pieces[i]!.object.quaternion.angleTo(rotation)).toBeCloseTo(0)
      if (pieces[0]!.object.scale.y === 1) {
        const expected = new Vector3(0, .935, 0).applyQuaternion(rotation).add(lower)
        expect(upper.distanceTo(expected)).toBeCloseTo(0)
      }
    }
  }
  expect(onLand).toHaveBeenCalledTimes(1)
  expect(onLand).toHaveBeenCalledWith(pieces[0]!.targetPosition, 3, expect.closeTo(0))
  expect(peakLean).toBeGreaterThan(.2)
  expect(peakLean).toBeLessThan(Math.PI / 4)
  for (const piece of pieces) expect(piece.object.position).toEqual(piece.targetPosition)
})

test.each([20, 60, 120])('glass supports the cube before it breaks at %i fps', fps => {
  const object = new Group()
  const impact = { position: new Vector3(1.18, .92, 0), breakSurface: vi.fn() }
  const targetPosition = new Vector3(1.18, 0, 0)
  const motion = gravityMotion([{ object, startPosition: new Vector3(0, .935, 0),
    startQuaternion: new Quaternion(), targetPosition, impact,
    targetQuaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2) }])
  let rested = false
  for (let frame = 1; frame <= Math.ceil(motion.duration * fps); frame++) {
    motion.update((frame - 1) / fps, frame / fps)
    if (!impact.breakSurface.mock.calls.length && object.position.equals(impact.position)) rested = true
  }
  expect(rested).toBe(true)
  expect(impact.breakSurface).toHaveBeenCalledTimes(1)
  expect(object.position).toEqual(targetPosition)
  expect(object.scale.toArray()).toEqual([1, 1, 1])
})
