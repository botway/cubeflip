import * as THREE from 'three'

export function createBlast(parent: THREE.Group, position: THREE.Vector3, color: string) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const root = new THREE.Group()
  root.position.copy(position)
  root.position.y = .16
  parent.add(root)

  const box = new THREE.BoxGeometry()
  const core = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color, emissive: color }))
  const rim = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 'white' }))
  core.add(rim)
  const light = new THREE.PointLight(color, 0, 5)
  light.position.y = 1.8
  const ring = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 80),
    new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = .04

  // Two populations in a single draw call: tumbling pieces and bright tracer sparks.
  const count = reduced ? 12 : 144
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
    pieces.setColorAt(i, tint.clone().lerp(white, spark ? Math.random() : .08))
    return {
      x: Math.cos(angle) * speed, z: Math.sin(angle) * speed,
      lift: Math.random() * (reduced ? .4 : 2.8),
      size: spark ? .035 + Math.random() * .05 : .13 + Math.random() * .2,
      life: .54 + Math.random() * .46, spark, angle,
    }
  })
  root.add(core, light, ring, pieces)

  return {
    update(seconds: number) {
      const t = Math.max(0, (seconds - .42) / .95)
      const charge = Math.min(1, seconds / .42)
      core.visible = seconds < .42
      pieces.visible = ring.visible = !core.visible
      light.intensity = reduced ? 1 : core.visible ? charge * 5 : 36 * Math.exp(-9 * t)
      if (core.visible) {
        const size = reduced ? 1.8 : 1 + Math.sin(charge * Math.PI * .74) * 1.1
        core.scale.setScalar(size)
        core.position.y = size / 2
        core.material.emissiveIntensity = charge ** 4 * 2
        return
      }
      ring.scale.setScalar(.6 + (reduced ? 1 : 3.2) * (1 - (1 - t) ** 4))
      ring.material.opacity = Math.max(0, 1 - t * 1.7)
      particles.forEach((p, i) => {
        const u = Math.min(1, t / p.life)
        const travel = 1 - (1 - u) ** 3
        transform.position.set(p.x * travel, (1 - u) * (1 + 4 * p.lift * u), p.z * travel)
        transform.rotation.set(p.angle + u * 5, -p.angle, p.spark ? 0 : u * 8, 'YXZ')
        const scale = p.size * (1 - u * u)
        transform.scale.set(scale * (p.spark ? 4 - 3 * u : 1), scale, scale)
        transform.updateMatrix()
        pieces.setMatrixAt(i, transform.matrix)
      })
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
      ring.geometry.dispose()
      ring.material.dispose()
    },
  }
}
