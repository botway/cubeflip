import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { CUBE_SIZE } from './theme'

export class LandingEffects {
  private readonly box = new BoxGeometry()
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)')
  private readonly pool: ReturnType<LandingEffects['create']>[] = []

  private readonly parent: Group

  constructor(parent: Group) { this.parent = parent }

  private create() {
    const group = new Group()
    const powder = new MeshBasicMaterial({ color: 0xe7dccc, transparent: true, depthWrite: false })
    const grains = Array.from({ length: 7 }, () => {
      const mesh = new Mesh(this.box, powder)
      group.add(mesh)
      return { mesh, direction: new Vector3(), size: 0, speed: 0 }
    })
    this.parent.add(group)
    const effect = { group, grains, powder, age: 0, strength: 0 }
    return effect
  }

  emit = (position: Vector3, layers: number, drop: number) => {
    const e = this.pool.find(item => !item.group.visible) ?? this.create()
    if (!this.pool.includes(e)) this.pool.push(e)
    e.group.position.copy(position)
    e.group.position.y -= CUBE_SIZE / 2 - .012
    e.group.visible = true
    e.age = 0
    e.strength = Math.min(1, .32 + .18 * (layers - 1) + .22 * drop)
    const count = this.reduced.matches ? 0 : 3 + Math.round(4 * e.strength)
    const start = Math.random() * Math.PI * 2
    e.grains.forEach((g, i) => {
      g.mesh.visible = i < count
      if (!g.mesh.visible) return
      const angle = start + (i + Math.random() * .35) * Math.PI * 2 / count
      g.direction.set(Math.cos(angle), 0, Math.sin(angle))
      g.direction.divideScalar(Math.max(Math.abs(g.direction.x), Math.abs(g.direction.z)))
      g.size = .024 + Math.random() * .028
      g.speed = .12 + Math.random() * .16
    })
    this.update(0)
  }

  update(delta: number) {
    for (const e of this.pool) {
      if (!e.group.visible) continue
      e.age += delta
      const t = Math.min(1, e.age / .26)
      e.powder.opacity = .58 * (1 - t)
      for (const g of e.grains) {
        if (!g.mesh.visible) continue
        g.mesh.position.copy(g.direction).multiplyScalar(.47 + g.speed * t * (2 - t))
        g.mesh.position.y = .016 + 4 * t * (1 - t) * g.speed * (.28 + .36 * e.strength)
        g.mesh.rotation.set(t * 3, g.speed * 10, t * 5)
        g.mesh.scale.setScalar(g.size * (1 - t * t))
      }
      if (t === 1) e.group.visible = false
    }
  }

  dispose() {
    for (const e of this.pool) {
      e.group.removeFromParent()
      e.powder.dispose()
    }
    this.box.dispose()
  }
}
