import * as THREE from 'three'
import type { BoardView } from '../render/BoardView'
import type { Glass } from './Glass'
import { SIZE } from './Overflow'

export const GLASS_SIZE = .94

export function createGlassView(board: BoardView, game: Glass, onBreak: (row: number, column: number, index: number) => void) {
  // A single instanced mesh with painted edges avoids refraction and extra render passes.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const sheen = ctx.createLinearGradient(0, 0, 128, 128)
  sheen.addColorStop(0, '#ecffffac')
  sheen.addColorStop(.28, '#77dbff45')
  sheen.addColorStop(.29, '#efffff91')
  sheen.addColorStop(.38, '#efffff91')
  sheen.addColorStop(.39, '#79ccff40')
  sheen.addColorStop(1, '#7bebff88')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, 128, 128)
  ctx.strokeStyle = '#cffaff'
  ctx.lineWidth = 6
  ctx.strokeRect(3, 3, 122, 122)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
  const geometry = new THREE.BoxGeometry(GLASS_SIZE, GLASS_SIZE, GLASS_SIZE)
  const mesh = new THREE.InstancedMesh(geometry, material, SIZE * SIZE * 4)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  board.group.add(mesh)
  const transform = new THREE.Object3D()
  const tracked = new Map<number, { pos: THREE.Vector3, start: number, broken: boolean }>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let dirty = false
  function reset() {
    mesh.count = 0
    tracked.clear()
    dirty = false
  }
  function update() {
    const now = performance.now()
    for (const cell of game.blocks) {
      if (tracked.has(cell) && !tracked.get(cell)!.broken) continue
      const pos = board.positionFor(Math.floor(cell / SIZE), cell % SIZE)
      tracked.set(cell, { pos, start: now, broken: false })
      dirty = true
    }
    let brokenCount = 0
    for (const [cell, state] of tracked) {
      if (!state.broken && !game.blocks.has(cell)) {
        onBreak(Math.floor(cell / SIZE), cell % SIZE, brokenCount++)
        state.broken = true
        state.start = now
        dirty = true
      }
    }
    if (!dirty) return
    dirty = false
    let index = 0
    for (const [cell, state] of tracked) {
      const t = reduced ? 1 : Math.min(1, (now - state.start) / 340)
      if (t < 1) dirty = true
      const { pos, broken } = state
      if (broken && t === 1) {
        tracked.delete(cell)
        continue
      }
      for (let i = 0; i < (broken ? 4 : 1); i++) {
        const x = i & 1 ? 1 : -1
        const z = i & 2 ? 1 : -1
        transform.position.copy(pos)
        transform.rotation.set(0, 0, 0)
        if (broken) {
          transform.position.x += x * (.24 + t * 1.1)
          transform.position.z += z * (.24 + t * 1.1)
          transform.position.y += t * (2.6 - 3 * t)
          transform.rotation.set(x * t * 5, z * t * 4, 0)
          transform.scale.set(.48, 1, .48).multiplyScalar(1 - t)
        } else {
          transform.scale.setScalar(1 - (1 - t) ** 3)
        }
        transform.updateMatrix()
        mesh.setMatrixAt(index++, transform.matrix)
      }
    }
    mesh.count = index
    mesh.instanceMatrix.needsUpdate = true
  }
  return { update, reset, dispose() {
    mesh.removeFromParent()
    mesh.dispose()
    geometry.dispose()
    material.dispose()
    texture.dispose()
  } }
}
