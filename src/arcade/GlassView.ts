import * as THREE from 'three'
import type { BoardView } from '../render/BoardView'
import type { Glass } from './Glass'
import { SIZE } from './Overflow'

import { CUBE_SIZE, LAYER_SPACING } from '../render/theme'

interface GlassSkin {
  mesh: THREE.Mesh
  add(cell: number, pos: THREE.Vector3, neighbor: (cell: number) => THREE.Vector3 | undefined): boolean
  finish(): void
  dispose(): void
}

export function createGlassView(board: BoardView, game: Pick<Glass, 'blocks' | 'glassLevel'>, onBreak: (row: number, column: number, index: number) => void, skin?: GlassSkin) {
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
  const geometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE)
  const size = board.fixedSize ?? SIZE
  const mesh = new THREE.InstancedMesh(geometry, material, size * size * 4)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  board.group.add(mesh)
  if (skin) board.group.add(skin.mesh)
  const transform = new THREE.Object3D()
  const tracked = new Map<number, { pos: THREE.Vector3, start: number, broken: boolean }>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let dirty = false
  let shaking: number[] = []
  let offset = 0
  function shake(cells: number[], amount: number) {
    shaking = amount ? cells : []
    offset = amount
    dirty = true
  }
  function reset() {
    mesh.count = 0
    tracked.clear()
    skin?.finish()
    dirty = false
  }
  function update(liftOffset?: (cell: number) => number) {
    const now = performance.now()
    for (const cell of game.blocks) {
      const existing = tracked.get(cell)
      if (existing && !existing.broken) {
        if (liftOffset !== undefined) {
          const y = board.positionFor(Math.floor(cell / size), cell % size).y + (game.glassLevel(cell) + liftOffset(cell)) * LAYER_SPACING
          if (existing.pos.y !== y) {
            existing.pos.y = y
            dirty = true
          }
        }
        continue
      }
      const pos = board.positionFor(Math.floor(cell / size), cell % size)
      pos.y += (game.glassLevel(cell) + (liftOffset?.(cell) ?? 0)) * LAYER_SPACING
      tracked.set(cell, { pos, start: liftOffset ? now - 340 : now, broken: false })
      dirty = true
    }
    let brokenCount = 0
    for (const [cell, state] of tracked) {
      if (!state.broken && !game.blocks.has(cell)) {
        onBreak(Math.floor(cell / size), cell % size, brokenCount++)
        state.broken = true
        state.start = now
        dirty = true
      }
    }
    if (!dirty) return false
    dirty = false
    const neighbor = (cell: number) => {
      const other = tracked.get(cell)
      if (!other || other.broken || (!reduced && now - other.start < 340)) return
      return other.pos
    }
    let index = 0
    for (const [cell, state] of tracked) {
      const t = reduced ? 1 : Math.min(1, (now - state.start) / 340)
      if (t < 1) dirty = true
      const { pos, broken } = state
      if (broken && t === 1) {
        tracked.delete(cell)
        continue
      }
      const center = shaking.includes(cell) ? pos.clone().add(new THREE.Vector3(offset, 0, -offset)) : pos
      if (skin && neighbor(cell) && skin.add(cell, center, neighbor)) continue
      const pieces = broken ? 4 : 1
      for (let i = 0; i < pieces; i++) {
        const x = i & 1 ? 1 : -1
        const z = i & 2 ? 1 : -1
        transform.position.copy(center)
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
    skin?.finish()
    mesh.count = index
    mesh.boundingSphere = null
    mesh.instanceMatrix.needsUpdate = true
    return true
  }
  return { mesh, pickMeshes: skin ? [mesh, skin.mesh] : [mesh], update, reset, shake, dispose() {
    skin?.dispose()
    mesh.removeFromParent()
    mesh.dispose()
    geometry.dispose()
    material.dispose()
    texture.dispose()
  } }
}
