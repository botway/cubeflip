import { expect, test } from 'vitest'
import { MeshBasicMaterial, Vector3 } from 'three'
import { CUBE_SIZE } from '../render/theme'
import { AREA, SIZE } from './Drill'
import { CubeSkin, surface } from './CubeSkin'

test('opaque neighbors hide interior faces until they separate or blast', () => {
  const skin = new CubeSkin(1,new MeshBasicMaterial())
  const centers = new Map()
  for (const cell of [0,1] as const) {
    const piece = {color:cell}
    const position = new Vector3(cell*CUBE_SIZE,0,0)
    centers.set(piece,position)
    skin.tiles.set(cell,{piece,spot:{cell,level:0},position,glow:1})
  }
  skin.update()
  expect(skin.owners).toHaveLength(10)
  skin.tiles.get(1)!.position.y += .1
  skin.update()
  expect(skin.owners).toHaveLength(12)
  skin.tiles.get(1)!.position.y = 0
  skin.update(false)
  expect(skin.owners).toHaveLength(12)
  const positions = skin.mesh.geometry.getAttribute('position')
  const start = positions.getX(0)
  skin.contract(centers,.8,2)
  skin.contract(centers,.5,3)
  expect(positions.getX(0)).toBeCloseTo(start*.5)
  expect(skin.mesh.geometry.getAttribute('color').getX(0)).toBe(3)
})

test('inside corners close on horizontal and vertical Ls but disappear in a filled square', () => {
  for (const [a,b,face] of [[1,SIZE,2],[1,AREA,4],[SIZE,AREA,0]]) {
    const tiles: Parameters<typeof surface>[0] = new Map()
    const add = (key:number) => {
      const level = Math.floor(key/AREA)
      tiles.set(key,{piece:{color:0},spot:{cell:key%AREA,level},position:new Vector3(0,level*CUBE_SIZE,0),glow:1})
    }
    const corners = () => {
      const result:number[] = []
      surface(tiles,(_,f,__,bits) => { if (f===face && bits) result.push(bits) })
      return result
    }
    const orientations = new Set<number>()
    const keys = [0,a,b,a+b]
    for (const missing of keys) {
      tiles.clear()
      keys.filter(k => k!==missing).forEach(add)
      expect(corners()).toHaveLength(1)
      orientations.add(corners()[0])
      add(missing)
      expect(corners()).toEqual([])
    }
    expect(orientations).toEqual(new Set([1,2,4,8]))
  }
})

test('joined cubes hide shared faces and four seams along each axis', () => {
  for (const key of [1, SIZE, AREA]) {
    const level = Number(key === AREA)
    const tiles: Parameters<typeof surface>[0] = new Map()
    tiles.set(0, {piece:{color:0}, spot:{cell:0,level:0}, position:new Vector3(), glow:1})
    const other = {piece:{color:0 as const}, spot:{cell:key % AREA,level},
      position:new Vector3(key === 1 ? CUBE_SIZE : 0, level*CUBE_SIZE, key === SIZE ? CUBE_SIZE : 0), glow:1}
    tiles.set(key, other)
    const masks: number[] = []
    surface(tiles, (_, __, mask) => masks.push(mask))
    expect(masks).toHaveLength(10)
    expect(masks.filter(mask => mask !== 15)).toHaveLength(8)
    other.position.y += CUBE_SIZE/2
    const separated: number[] = []
    surface(tiles, (_, __, mask) => separated.push(mask))
    expect(separated).toEqual(Array(12).fill(15))
  }
})
