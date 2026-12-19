import { expect, test } from 'vitest'
import { Vector3 } from 'three'
import { createGlassSkin } from './GlassSkin'

test('a high glass sheet pulses as one surface while lower glass stays clear', () => {
  const skin = createGlassSkin(5, cell => cell < 2)
  const cells = [new Vector3(0,6,0),new Vector3(1,6,0),new Vector3(2,0,0),new Vector3(3,0,0)]
  cells.forEach((pos,cell) => skin.add(cell,pos,i => cells[i]))
  skin.finish()
  const {geometry,material} = skin.mesh
  expect(geometry.drawRange.count).toBe(120)
  const mask = geometry.getAttribute('warning').array
  expect(mask.slice(0,60).every(v => v === 1)).toBe(true)
  expect(mask.slice(60,120).every(v => v === 0)).toBe(true)
  skin.setWarning(.8,.005)
  expect(material.uniforms.pulse.value).toBe(.8)
  expect(material.uniforms.shake.value).toBe(.005)
  skin.dispose()
})

test('a joined L removes internal faces, then separates when the elbow breaks', () => {
  const skin = createGlassSkin(5)
  const cells = new Map([[0,new Vector3()], [1,new Vector3(.9,0,0)], [5,new Vector3(0,0,.9)]])
  const draw = () => {
    for (const [cell, pos] of cells) skin.add(cell, pos, i => cells.get(i))
    skin.finish()
    return skin.mesh.geometry.drawRange.count
  }
  expect(draw()).toBe((3*6 - 4)*6)
  const borders = skin.mesh.geometry.getAttribute('borders')
  expect(borders.getZ(0)).toBe(1)
  expect(borders.getY(0)).toBe(1)
  cells.get(5)!.y = .9
  expect(draw()).toBe(10*6)
  cells.delete(0)
  expect(draw()).toBe(0)
  expect(skin.mesh.visible).toBe(false)
  skin.dispose()
})
