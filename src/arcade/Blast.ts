import * as THREE from 'three'
import { CUBE_SIZE, CUBE_SPACING, FACE_STYLES } from '../render/theme'
import { exposedColorOf, type CubeState } from '../simulation/gameState'

export const IMPACT = .42
const spread = .95
export const BLAST_DURATION = IMPACT + spread

// Assign overlapping blast areas to the nearest center, with stable ties.
export function blastTargets(centers: CubeState[], cleared: CubeState[]) {
  const groups = centers.map(() => [] as CubeState[])
  for (const cube of cleared) {
    if (centers.includes(cube)) continue
    let nearest = 0
    let distance = Infinity
    centers.forEach((c, i) => {
      const d = (cube.row - c.row) ** 2 + (cube.column - c.column) ** 2
      if (d < distance) {
        nearest = i
        distance = d
      }
    })
    groups[nearest].push(cube)
  }
  return groups
}

export function createBlast(parent: THREE.Group) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const root = new THREE.Group()
  root.visible = false
  root.position.y = .16
  parent.add(root)

  const color = 0xffffff
  const box = new THREE.BoxGeometry()
  const core = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color, emissive: color }))
  const rim = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 'white' }))
  core.add(rim)
  // An additive disc keeps the lighting shader variant stable across the entire board.
  const disc = new THREE.CircleGeometry(2.6, 40)
  const colors = new Float32Array(disc.attributes.position.count * 3)
  colors.fill(1, 0, 3)
  disc.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const glow = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  glow.rotation.x = -Math.PI / 2
  glow.position.y = .03
  const ring = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 80),
    new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = .04

  // Two populations in a single draw call: tumbling pieces and bright tracer sparks.
  const mobile = matchMedia('(pointer: coarse)').matches
  const count = reduced ? 12 : mobile ? 84 : 144
  const perTile = reduced ? 0 : mobile ? 4 : 8
  const shards = Array.from({ length: perTile * 8 }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vz: 0, lift: 0, delay: 0, spin: 0,
  }))
  let shardCount = 0
  let rotation = 0
  const material = new THREE.MeshBasicMaterial()
  const pieces = new THREE.InstancedMesh(box, material, count)
  pieces.frustumCulled = false
  pieces.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const transform = new THREE.Object3D()
  const tint = new THREE.Color(color)
  const white = new THREE.Color('white')
  const particles = Array.from({ length: count }, (_, i) => {
    const angle = i * 2.4
    const spark = i % 3 !== 0
    const speed = (.8 + Math.random() * 3.2) * (reduced ? .25 : 1)
    pieces.setColorAt(i, white)
    return {
      x: Math.cos(angle) * speed, z: Math.sin(angle) * speed,
      lift: Math.random() * (reduced ? .4 : 2.8),
      size: spark ? .035 + Math.random() * .05 : .13 + Math.random() * .2,
      brightness: spark ? Math.random() : .08, life: .54 + Math.random() * .46, spark, angle,
    }
  })
  root.add(core, glow, ring, pieces)

  return {
    root,
    begin(position: THREE.Vector3, center: CubeState, targets: CubeState[]) {
      const color = FACE_STYLES[exposedColorOf(center)].color
      root.position.set(position.x, .16, position.z)
      rotation = Math.random() * Math.PI * 2
      root.visible = true
      core.material.color.set(color)
      core.material.emissive.set(color)
      glow.material.color.set(color)
      ring.material.color.set(color)
      particles.forEach((p, i) => pieces.setColorAt(i, tint.set(color).lerp(white, p.brightness)))
      // Borrow slots from the central burst. Even eight tall stacks cost one instanced draw.
      shardCount = 0
      for (const cube of targets) {
        const dx = (cube.column - center.column) * CUBE_SPACING
        const dz = (cube.row - center.row) * CUBE_SPACING
        const distance = Math.hypot(dx, dz)
        // Invert the ring's quartic easing to find its arrival time.
        const arrival = 1 - (1 - (distance - .6) / 3.2) ** .25
        for (let i = 0; i < perTile; i++) {
          const shard = shards[shardCount++]
          const level = Math.round(i * (cube.height - 1) / (perTile - 1))
          const face = level ? cube.stackLayers[level - 1].faces.top : cube.faces.top
          const sx = i & 1 ? 1 : -1
          const sz = i & 2 ? 1 : -1
          shard.x = dx + sx * .22
          shard.z = dz + sz * .22
          shard.y = .43 + level * (CUBE_SIZE + .035) + (mobile ? 0 : i & 4 ? .21 : -.21)
          const speed = 1.1 + Math.random() * 1.4
          shard.vx = dx / distance * speed + sx * .7
          shard.vz = dz / distance * speed + sz * .7
          shard.lift = .6 + Math.random() * 1.4
          shard.delay = arrival + .09 * i / perTile
          shard.spin = sx * (3 + Math.random() * 5)
          pieces.setColorAt(count - shardCount, tint.set(FACE_STYLES[face].color).lerp(white, i % 2 * .12))
        }
      }
      pieces.instanceColor!.needsUpdate = true
    },
    update(seconds: number) {
      const t = Math.max(0, (seconds - IMPACT) / spread)
      const charge = Math.min(1, seconds / IMPACT)
      core.visible = seconds < IMPACT
      pieces.visible = ring.visible = !core.visible
      glow.material.opacity = reduced ? .12 : core.visible ? charge * .32 : .95 * Math.exp(-8 * t)
      if (core.visible) {
        const size = reduced ? 1.8 : 1 + Math.sin(charge * Math.PI * .74) * 1.1
        core.scale.setScalar(size)
        core.position.y = size / 2
        core.material.emissiveIntensity = charge ** 4 * 2
        return
      }
      ring.scale.setScalar(.6 + (reduced ? 1 : 3.2) * (1 - (1 - t) ** 4))
      ring.material.opacity = Math.max(0, 1 - t * 1.7)
      const cos = Math.cos(rotation)
      const sin = Math.sin(rotation)
      for (let i = 0; i < count - shardCount; i++) {
        const p = particles[i]
        const u = Math.min(1, t / p.life)
        const travel = 1 - (1 - u) ** 3
        transform.position.set((p.x * cos - p.z * sin) * travel, (1 - u) * (1 + 4 * p.lift * u), (p.z * cos + p.x * sin) * travel)
        transform.rotation.set(p.angle + u * 5, -p.angle - rotation, p.spark ? 0 : u * 8, 'YXZ')
        const scale = p.size * (1 - u * u)
        transform.scale.set(scale * (p.spark ? 4 - 3 * u : 1), scale, scale)
        transform.updateMatrix()
        pieces.setMatrixAt(i, transform.matrix)
      }
      for (let i = 0; i < shardCount; i++) {
        const p = shards[i]
        const u = THREE.MathUtils.clamp((t - p.delay) / .74, 0, 1)
        const travel = u * (2 - u)
        transform.position.set(p.x + p.vx * travel,
          p.y * (1 - u * u) + 4 * p.lift * u * (1 - u), p.z + p.vz * travel)
        transform.rotation.set(u * p.spin, u * 5, -u * p.spin)
        transform.scale.set(.43, mobile ? .84 : .43, .43).multiplyScalar((1 - u) ** 1.4)
        transform.updateMatrix()
        pieces.setMatrixAt(count - 1 - i, transform.matrix)
      }
      pieces.instanceMatrix.needsUpdate = true
    },
    dispose() {
      root.removeFromParent()
      pieces.dispose()
      box.dispose()
      material.dispose()
      core.material.dispose()
      rim.geometry.dispose()
      rim.material.dispose()
      disc.dispose()
      glow.material.dispose()
      ring.geometry.dispose()
      ring.material.dispose()
    },
  }
}
