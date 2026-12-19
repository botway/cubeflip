import { drawFaceGlyph } from '../render/faceGlyph'
import * as THREE from 'three'
import { GameView } from '../render/GameView'
import { CUBE_SIZE as unit, CUBE_SPACING, FACE_STYLES } from '../render/theme'
import { CubeSkin } from './CubeSkin'
import { createGlassSkin } from './GlassSkin'
import { createGlassView } from '../arcade/GlassView'
import { Drill, BASE_LAYERS, CEILING, AREA, SIZE, row, col, type Spot, type Piece, type Roll } from './Drill'

const capacity = SIZE ** 3
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

function warningRims() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.shadowColor = 'rgba(255,255,255,.45)'
  ctx.shadowBlur = 10
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 6
  ctx.strokeRect(11, 11, 234, 234)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
  const rims = new THREE.InstancedMesh(new THREE.BoxGeometry(unit, unit, unit), material, AREA * (CEILING+1))
  material.polygonOffset = true
  material.polygonOffsetFactor = -1
  material.polygonOffsetUnits = -1
  rims.count = 0
  rims.frustumCulled = false
  return rims
}

export class Mine {
  readonly view = new GameView(document.getElementById('game')!)
  private game: Drill
  private readonly survival: boolean
  private readonly warnings: { mesh: THREE.InstancedMesh | null; index: number; rest: THREE.Vector3; tile?: Piece }[] = []
  private readonly warningMatrix = new THREE.Matrix4()
  private readonly rims = warningRims()
  private readonly warningColor = new THREE.Color()
  private skin?: CubeSkin
  private rollingSkin?: CubeSkin
  private glass: ReturnType<typeof createGlassView>
  private readonly glassSkin?: ReturnType<typeof createGlassSkin>
  private glassDanger = false
  private geometry = new THREE.BoxGeometry(unit, unit, unit)
  private transform = new THREE.Object3D()
  private batches = new Map<string, { mesh: THREE.InstancedMesh; pieces: Piece[] }>()
  private glassLevels = new Map<number, number>()
  private holdGlass = false
  private dirty = true
  private frame?: (now: number) => void
  private spots = new Map<Piece, Spot>()
  private sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(.105,.105,.105),
    new THREE.MeshBasicMaterial(), 360)

  constructor(game: Drill, shatter: (r: number, c: number, index: number) => void, survival: boolean) {
    this.game = game
    this.view.board.fixedSize = SIZE
    this.view.sync([], true)
    if (CUBE_SPACING === unit) {
      this.glassSkin = createGlassSkin(SIZE, cell => survival && game.glassLevel(cell) >= CEILING - 2)
    }
    this.glass = createGlassView(this.view.board, game, shatter, this.glassSkin)
    this.sparks.count = 0
    this.sparks.frustumCulled = false
    this.view.board.group.add(this.sparks)
    if (survival) this.view.board.group.add(this.rims)
    this.survival = survival
    this.reset()
    this.view.start(() => {
      const now = performance.now()
      const animating = !!this.frame
      this.frame?.(now)
      const warning = !reduced && (this.warnings.length > 0 || this.glassDanger)
      if (warning) this.pulseWarnings(now)
      const glassChanged = !this.holdGlass && this.glass.update()
      const changed = animating || warning || glassChanged || this.dirty
      this.dirty = false
      return changed
    })
  }

  reset() {
    this.glass.reset()
    this.glassLevels = this.currentGlassLevels()
    this.spots = this.game.positions()
    this.frameBoard(true)
    this.draw()
  }

  private frameBoard(snap: boolean) {
    this.view.frameContent(Math.max(BASE_LAYERS + 2, this.game.height), snap)
  }

  private batch(piece: Piece) {
    const key = String(piece.color) + (piece.power ?? '')
    let batch = this.batches.get(key)
    if (batch && batch.mesh.count < batch.mesh.instanceMatrix.count) return batch
    if (batch) {
      const old = batch.mesh
      const mesh = new THREE.InstancedMesh(this.geometry, old.material, old.count * 2)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceMatrix.array.set(old.instanceMatrix.array)
      mesh.count = old.count
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.setColorAt(0, new THREE.Color())
      mesh.instanceColor!.array.set(old.instanceColor!.array)
      old.removeFromParent()
      old.dispose()
      this.view.board.group.add(mesh)
      batch.mesh = mesh
      return batch
    }
    const material = this.view.faceMaterials[piece.color].clone()
    if (piece.power) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 512
      const ctx = canvas.getContext('2d')!
      ctx.scale(2, 2)
      ctx.fillStyle = '#10182e'
      ctx.fillRect(0,0,256,256)
      ctx.strokeStyle = FACE_STYLES[piece.color].color
      ctx.lineWidth = 22
      ctx.strokeRect(14,14,228,228)
      ctx.fillStyle = '#ffffff'
      drawFaceGlyph(ctx, piece.power === 'cross' ? '✚' : '✹', 1.5)
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      // Keep the regular face filtering as the cube turns edge-on.
      texture.anisotropy = material.map?.anisotropy ?? 1
      material.map = texture
      material.emissive.set(FACE_STYLES[piece.color].color).multiplyScalar(.22)
    }
    const mesh = new THREE.InstancedMesh(this.geometry, material, capacity)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    this.view.board.group.add(mesh)
    batch = { mesh, pieces: [] }
    this.batches.set(key, batch)
    return batch
  }

  pick(event: PointerEvent) {
    const batches = [...this.batches.values()]
    const objects: THREE.Object3D[] = [...batches.map(b => b.mesh), ...this.glass.pickMeshes]
    if (this.skin?.mesh.visible) objects.push(this.skin.mesh)
    const hit = this.view.pickObjects(event, objects)
    if (this.skin && hit?.object === this.skin.mesh && hit.faceIndex != null) {
      return this.skin.owners[Math.floor(hit.faceIndex / 2)] ?? null
    }
    if (!hit || hit.instanceId === undefined) return null
    const batch = batches.find(b => b.mesh === hit.object)
    return batch?.pieces[hit.instanceId] ?? null
  }

  private position(spot: Spot) {
    const p = this.view.board.positionFor(row(spot.cell), col(spot.cell))
    p.y += spot.level * unit
    return p
  }

  private draw(change?: (piece: Piece, obj: THREE.Object3D) => number, hidden?: ReadonlySet<Piece>) {
    this.dirty = true
    for (const {mesh, pieces} of this.batches.values()) {
      mesh.count = 0
      pieces.length = 0
    }
    const merge = this.game.cubeSlabs && CUBE_SPACING === unit
    if (merge && !this.skin) {
      this.skin = new CubeSkin(this.view.faceMaterials[0].map?.anisotropy ?? 1)
      this.view.board.group.add(this.skin.mesh)
    }
    this.skin?.tiles.clear()
    this.warnings.length = 0
    const danger = !change && this.survival ? this.game.ceilingWarnings() : undefined
    const obj = this.transform
    for (const [piece, spot] of this.spots) {
      if (piece.glass || hidden?.has(piece)) continue
      obj.position.copy(this.position(spot))
      obj.rotation.set(0,0,0)
      obj.scale.setScalar(1)
      const glow = change?.(piece, obj) ?? 1
      const warning = danger?.has(piece)
      if (merge && this.skin && !piece.power && obj.scale.x === 1 && obj.scale.y === 1 &&
          obj.rotation.x === 0 && obj.rotation.z === 0) {
        const position = obj.position.clone()
        this.skin.tiles.set(spot.level*AREA + spot.cell, {piece,spot,position,glow})
        if (warning) this.warnings.push({mesh:null, index:0, rest:position, tile:piece})
        continue
      }
      const {mesh, pieces} = this.batch(piece)
      obj.updateMatrix()
      mesh.setMatrixAt(mesh.count, obj.matrix)
      if (warning) this.warnings.push({mesh, index: mesh.count, rest: obj.position.clone()})
      mesh.setColorAt(mesh.count++, new THREE.Color(glow,glow,glow))
      pieces.push(piece)
    }
    this.glassDanger = false
    this.glassSkin?.setWarning(0,0)
    if (!change && this.survival) {
      for (const cell of this.game.blocks) {
        const level = this.game.glassLevel(cell)
        if (level >= CEILING - 2 && this.game.exposed(cell)) {
          if (this.glassSkin) this.glassDanger = true
          else this.warnings.push({mesh: null, index: 0, rest: this.position({cell, level})})
        }
      }
    }
    this.skin?.update(!this.warnings.length)
    this.rims.count = 0
    if (this.warnings.length || this.glassDanger) this.pulseWarnings(performance.now())
    for (const {mesh} of this.batches.values()) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.boundingSphere = null
    }
  }

  private pulseWarnings(now: number) {
    const phase = now * Math.PI / 540
    const pulse = reduced ? .7 : (.5 + .5 * Math.cos(phase)) ** 2
    const shake = reduced ? 0 : unit * .007 * pulse ** 3 * Math.sin(phase * 7)
    if (this.glassDanger) this.glassSkin?.setWarning(pulse,shake)
    this.rims.material.opacity = .45 + .52 * pulse
    this.warningColor.setRGB(1 + 2.4 * pulse, 1 + 1.45 * pulse, 1 + 1.2 * pulse)
    let rim = 0
    for (const {mesh, index, rest, tile} of this.warnings) {
      if (!mesh) {
        if (tile) {
          this.skin?.tint(tile, this.warningColor, shake)
          continue
        }
        this.rims.setMatrixAt(rim++, this.warningMatrix.makeTranslation(rest.x, rest.y, rest.z))
        continue
      }
      this.warningMatrix.makeTranslation(rest.x + shake, rest.y, rest.z - shake)
      if (!reduced) {
        mesh.setMatrixAt(index, this.warningMatrix)
        mesh.instanceMatrix.needsUpdate = true
      }
      this.rims.setMatrixAt(rim++, this.warningMatrix)
      mesh.setColorAt(index, this.warningColor)
      mesh.instanceColor!.needsUpdate = true
    }
    this.rims.count = rim
    this.rims.instanceMatrix.needsUpdate = true
  }

  private animate(ms: number, draw: (t: number) => void) {
    return new Promise<void>(resolve => {
      const start = performance.now()
      this.frame = now => {
        const t = reduced ? 1 : Math.min(1, (now-start)/ms)
        draw(t)
        if (t === 1) {
          this.frame = undefined
          resolve()
        }
      }
    })
  }

  private currentGlassLevels() {
    return new Map([...this.game.blocks].map(cell => [cell, this.game.glassLevel(cell)] as const))
  }

  async blocked(target: Piece, glassCell: number | null) {
    if (reduced) return
    const sheet = glassCell === null ? [] : this.game.glassSheet(glassCell)
    const spot = this.spots.get(target)
    const slab = spot && this.game.movingSlab(spot)
    await this.animate(220, t => {
      const offset = unit * .044 * Math.sin(t * Math.PI * 4) * (1 - t) ** 2
      if (glassCell !== null) this.glass.shake(sheet, offset)
      this.draw((piece, obj) => {
        if (piece !== target && !slab?.has(piece)) return 1
        obj.position.x += offset
        obj.position.z -= offset
        return 1 + .35 * Math.sin(Math.PI * t)
      })
    })
    this.draw()
  }

  async roll({targets,pivot,dx,dz,lift,slide}: Roll) {
    this.holdGlass = true
    const group = new THREE.Group()
    group.position.copy(this.position(pivot)).addScaledVector(new THREE.Vector3(dx,-1,dz),unit/2)
    const skin = this.rollingSkin ??= new CubeSkin(1,this.skin?.mesh.material)
    skin.tiles.clear()
    for (const piece of targets.keys()) {
      const spot = this.spots.get(piece)!
      const position = this.position(spot).sub(group.position)
      this.spots.delete(piece)
      if (piece.power) {
        const cube = new THREE.Mesh(this.geometry,this.batch(piece).mesh.material)
        cube.position.copy(position)
        cube.castShadow = true
        group.add(cube)
      } else {
        skin.tiles.set(spot.level*AREA+spot.cell,{piece,spot,position,glow:1})
      }
    }
    skin.update()
    group.add(skin.mesh)
    this.view.board.group.add(group)
    this.draw(() => 1)
    const axis = new THREE.Vector3(dz,0,-dx)
    const start = group.position.clone()
    await this.animate(slide ? 285 : lift ? 510 : 380,t => {
      if (slide) {
        const distance = unit*t*t*(3-2*t)
        group.position.set(start.x+dx*distance,start.y,start.z+dz*distance)
        return
      }
      const rise = Math.min(1,t/.36)
      const u = lift ? Math.max(0,(t-.36)/.64) : t
      group.position.y = start.y + lift*unit*rise*rise*(3-2*rise)
      group.setRotationFromAxisAngle(axis,Math.PI/2*u*u*(3-2*u))
    })
    group.removeFromParent()
    for (const [piece,spot] of targets) this.spots.set(piece,spot)
    await this.settle()
  }

  async settle(rolling?: Piece, shatter = false, lifting = false, cavity = false) {
    this.holdGlass = shatter
    const old = this.spots
    this.spots = this.game.positions()
    const paths = new Map<Piece, { from: THREE.Vector3; to: THREE.Vector3 }>()
    const added = this.game.columns.map(column => column.filter(p => !p.gap && !old.has(p)).length)
    for (const [piece, spot] of this.spots) {
      const prev = old.get(piece)
      if (!prev) {
        const to = this.position(spot)
        paths.set(piece, { from: to.clone().setY(to.y - added[spot.cell] * unit), to })
      } else if (prev.cell !== spot.cell || prev.level !== spot.level) {
        paths.set(piece, {from: this.position(prev), to: this.position(spot)})
      }
    }
    this.frameBoard(false)
    this.draw((piece,obj) => {
      const path = paths.get(piece)
      if (path) obj.position.copy(path.from)
      return 1
    })
    const oldHeights = this.glassLevels
    this.glassLevels = this.currentGlassLevels()
    if (!paths.size) {
      this.glass.update(() => 0)
      return this.draw()
    }
    const fullFloor = lifting && added.every(count => count === 1)
    await this.animate(fullFloor ? 540 : lifting ? 340 : shatter ? 490 : rolling ? 325 : 260, t => {
      if (t >= .64) this.holdGlass = false
      if (!this.holdGlass && this.glassLevels.size) {
        this.glass.update(cell => {
          const delta = (oldHeights.get(cell) ?? (lifting ? -1 : 0)) - this.game.glassLevel(cell)
          const u = rolling ? Math.max(0, (t-.4)/.6) : t
          const progress = lifting ? t*t*(3-2*t) : delta > 0 ? u*u : 1 - (1-u)**3
          return delta * (1 - progress)
        })
      }
      this.draw((piece, obj) => {
        const path = paths.get(piece)
        if (!path) return 1
        const {from,to} = path
        if (piece === rolling) {
          if (cavity) {
            // Tuck the rotating corners into the opening, then fall inside it.
            const slide = Math.min(1, t / (from.y > to.y ? .62 : 1))
            const u = slide * slide * (3 - 2 * slide)
            const angle = u * Math.PI / 2
            const fit = 1 / (Math.cos(angle) + Math.sin(angle))
            obj.scale.set(from.x === to.x ? 1 : fit, fit, from.z === to.z ? 1 : fit)
            obj.position.lerpVectors(from, to, u)
            obj.position.y = from.y + (to.y - from.y) * Math.max(0, (t - .62) / .38) ** 2
            obj.rotation.set((to.z-from.z)/unit*angle, 0, (from.x-to.x)/unit*angle)
            return 1
          }
          if (to.y > from.y) {
            // Lift clear of the step, then roll over its edge.
            const lift = Math.min(1, t / .52)
            const roll = Math.max(0, (t - .42) / .58)
            const angle = roll * roll * (3 - 2 * roll) * Math.PI / 2
            obj.position.lerpVectors(from, to, (1 - Math.cos(angle) + Math.sin(angle)) / 2)
            obj.position.y = from.y + (to.y - from.y) * lift * lift * (3 - 2 * lift)
              + unit * (Math.cos(angle) + Math.sin(angle) - 1) / 2
            obj.rotation.set((to.z-from.z)/unit*angle, 0, (from.x-to.x)/unit*angle)
            return 1
          }
          const progress = shatter ? Math.min(1,t/.64) : t
          const u = progress*progress*(3-2*progress)
          const arc = Math.sin(Math.PI*u)
          obj.position.lerpVectors(from,to,u)
          const landing = to.y + (shatter ? unit : 0)
          obj.position.y += (landing-to.y)*u + arc * (.2 + Math.max(0,from.y-landing)*.32)
          if (shatter) obj.position.y -= unit*Math.max(0,(t-.64)/.36)**2
          obj.rotation.set((to.z-from.z)/unit*u*Math.PI/2,0,(from.x-to.x)/unit*u*Math.PI/2)
        } else {
          const u = rolling ? Math.max(0,(t-.4)/.6) : t
          const rise = u*u*(3-2*u)
          obj.position.lerpVectors(from,to,lifting ? rise : from.y < to.y ? 1 - (1-u)**3 : u*u)
        }
        return 1
      })
    })
    this.draw()
  }

  async blast(pieces: Set<Piece>, created: ReadonlyMap<Piece,unknown>) {
    // Keep each connected match welded through the pulse and contraction.
    // A surviving power-up anchors its group's contraction.
    const skin = this.rollingSkin ??= new CubeSkin(1,this.skin?.mesh.material)
    skin.tiles.clear()
    const centers = new Map<Piece,THREE.Vector3>()
    const matched = new Set([...pieces,...created.keys()])
    for (const piece of matched) {
      const spot = this.spots.get(piece)!
      skin.tiles.set(spot.level*AREA+spot.cell,{piece,spot,position:this.position(spot),glow:1})
    }
    for (const tile of skin.tiles.values()) {
      if (centers.has(tile.piece)) continue
      const center = new THREE.Vector3()
      let anchor: THREE.Vector3 | undefined
      const group = new Set([tile])
      for (const member of group) {
        const {piece,spot,position} = member
        centers.set(piece,center)
        center.add(position)
        if (created.has(piece)) anchor = position
        const key = spot.level*AREA+spot.cell
        for (const shift of [1,-1,SIZE,-SIZE,AREA,-AREA]) {
          const other = skin.tiles.get(key+shift)
          if (!other || other.piece.color !== piece.color) continue
          if (Math.abs(shift) === 1 && row(other.spot.cell) !== row(spot.cell)) continue
          if (Math.abs(shift) === SIZE && other.spot.level !== spot.level) continue
          group.add(other)
        }
      }
      if (anchor) center.copy(anchor)
      else center.divideScalar(group.size)
    }
    this.draw(() => 1,matched)
    // Different colors can separate as they shrink towards separate centers.
    skin.update(false)
    this.view.board.group.add(skin.mesh)
    const particles = [...pieces].slice(0,60).flatMap(piece => {
      const origin = this.position(this.spots.get(piece)!)
      return Array.from({length:6}, () => ({
        origin, color: new THREE.Color(FACE_STYLES[piece.color].color),
        velocity: new THREE.Vector3(Math.random()-.5,Math.random(),Math.random()-.5).multiplyScalar(2.4),
      }))
    })
    this.sparks.count = reduced ? 0 : particles.length
    particles.forEach((p,i) => this.sparks.setColorAt(i,p.color))
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true
    await this.animate(430,t => {
      const fuse = Math.min(1,t/.42)
      const burst = Math.min(1,Math.max(0,(t-.42)/.4))
      const scale = (1 + .045*Math.sin(fuse*Math.PI)) * (1-burst*burst)
      skin.contract(centers,scale,1 + 4*fuse*fuse)
      const u = Math.max(0,(t-.42)/.58)
      particles.forEach((p,i) => {
        const obj = this.transform
        obj.position.copy(p.origin).addScaledVector(p.velocity,u)
        obj.position.y -= 1.65*u*u
        obj.rotation.set(i+u*5,u*4,i)
        obj.scale.setScalar(u ? 1-u : 0)
        obj.updateMatrix()
        this.sparks.setMatrixAt(i,obj.matrix)
      })
      this.sparks.instanceMatrix.needsUpdate = true
    })
    this.sparks.count = 0
    skin.mesh.removeFromParent()
  }
}
