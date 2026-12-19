import * as THREE from 'three'
import { CUBE_SIZE as unit, FACE_STYLES } from '../render/theme'
import { drawFaceGlyph } from '../render/faceGlyph'
import { SIZE, AREA, CEILING, col, row, type Piece, type Spot } from './Drill'

// Directions in grid coordinates. Each row gives the normal, right and up
// axes of one face, so the same edge test works on walls and overhangs.
type Axis = [number, number, number]
const X: Axis = [1,0,0], Y: Axis = [0,1,0], Z: Axis = [0,0,1]
const nx: Axis = [-1,0,0], ny: Axis = [0,-1,0], nz: Axis = [0,0,-1]
const faces: [Axis, Axis, Axis][] = [
  [X,nz,Y], [nx,Z,Y], [Y,X,nz], [ny,X,Z], [Z,X,Y], [nz,nx,Y],
]

interface Tile {
  piece: Piece
  spot: Spot
  position: THREE.Vector3
  glow: number
}

// Corner order follows the quad vertices: bottom left through top right.
const cornerEdges = [5,6,9,10]
export function surface(tiles: Map<number, Tile>, emit: (tile: Tile, face: number, mask: number, corners: number) => void, cullOpaque = true) {
  for (const tile of tiles.values()) {
    const {piece,spot,position} = tile
    const x = col(spot.cell), z = row(spot.cell)
    function joins(dx: number, dy: number, dz: number, opaque = false) {
      if (x+dx < 0 || x+dx >= SIZE || z+dz < 0 || z+dz >= SIZE) return false
      const neighbor = tiles.get((spot.level+dy)*AREA + spot.cell + dx + dz*SIZE)
      return neighbor && (neighbor.piece.color === piece.color || opaque) &&
        Math.abs(neighbor.position.y - position.y - dy*unit) < .0001 &&
        (!opaque || (Math.abs(neighbor.position.x-position.x-dx*unit)<.0001 &&
          Math.abs(neighbor.position.z-position.z-dz*unit)<.0001))
    }
    for (let face = 0; face < 6; face++) {
      const [normal,u,v] = faces[face]
      if (joins(normal[0],normal[1],normal[2],cullOpaque)) continue
      let mask = 0
      for (let edge=0; edge<4; edge++) {
        const axis = edge < 2 ? u : v
        const sign = edge % 2 ? 1 : -1
        const a = axis[0]*sign, b = axis[1]*sign, c = axis[2]*sign
        if (!joins(a,b,c) || joins(a+normal[0], b+normal[1], c+normal[2])) mask |= 1 << edge
      }
      let corners = 0
      for (let i=0; i<4; i++) {
        if (mask & cornerEdges[i]) continue
        const h = i&1 ? 1 : -1, k = i&2 ? 1 : -1
        const a = h*u[0]+k*v[0], b = h*u[1]+k*v[1], c = h*u[2]+k*v[2]
        // Two open edges meet here. Continue their inset strokes unless
        // the diagonal tile also exposes a face in this plane.
        if (!joins(a,b,c) || joins(a+normal[0],b+normal[1],c+normal[2])) corners |= 1<<i
      }
      emit(tile,face,mask,corners)
    }
  }
}

// Only the glyphs need a texture. Draw the contour at screen resolution.
const height = 256*FACE_STYLES.length
function atlas(anisotropy: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  FACE_STYLES.forEach((style, color) => {
    ctx.save()
    ctx.translate(0,color*256)
    ctx.fillStyle = style.color
    ctx.fillRect(0,0,256,256)
    ctx.translate(16,16)
    ctx.scale(224/256,224/256)
    ctx.fillStyle = 'rgba(255,255,255,.92)'
    drawFaceGlyph(ctx,style.symbol)
    ctx.restore()
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = anisotropy
  return map
}

export class CubeSkin {
  readonly tiles = new Map<number,Tile>()
  readonly owners: Piece[] = []
  private readonly geometry = new THREE.BufferGeometry()
  readonly mesh: THREE.Mesh
  private capacity = 0
  private readonly ranges = new Map<Piece, [number,number]>()
  constructor(anisotropy: number, shared?: THREE.Material | THREE.Material[]) {
    const material = shared ?? new THREE.MeshStandardMaterial({
      map: atlas(anisotropy), vertexColors:true, roughness:.52, metalness:.04,
    })
    if (!shared && material instanceof THREE.MeshStandardMaterial) {
      material.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute vec4 contour; varying vec4 vContour;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            vContour = contour;
          `)
        shader.fragmentShader = 'varying vec4 vContour;\n' +
          shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            // Offset the entire contour, including concave turns, in pixels.
            vec2 st = vContour.xy;
            vec2 px = max(sqrt(dFdx(st)*dFdx(st) + dFdy(st)*dFdy(st)), vec2(.0001));
            vec4 dist = vec4(st.x,1.-st.x,st.y,1.-st.y) / px.xxyy;
            vec4 bits = vec4(1.,2.,4.,8.);
            vec4 sides = dist + 100. * (1.-mod(floor((vContour.z+.5)/bits),2.));
            vec4 bends = max(dist.xyxy,dist.zzww) + 100. * (1.-mod(floor((vContour.w+.5)/bits),2.));
            vec4 lines = min(sides,bends);
            float d = min(min(lines.x,lines.y),min(lines.z,lines.w));
            float span = 1. / max(px.x,px.y);
            float inset = clamp(.029*span,.85,3.);
            float thickness = clamp(.033*span,1.15,3.5);
            float stroke = smoothstep(-.55,.55,d-inset)
                         - smoothstep(-.55,.55,d-inset-thickness);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(1.),.35*stroke);
          `)
      }
    }
    this.mesh = new THREE.Mesh(this.geometry, material)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.reserve(AREA * CEILING)
  }

  private reserve(count: number) {
    if (count <= this.capacity) return
    if (this.capacity) this.geometry.dispose()
    this.capacity = count * 2
    for (const name of ['position','normal','uv','color','contour']) {
      const width = name === 'uv' ? 2 : name === 'contour' ? 4 : 3
      this.geometry.setAttribute(name,new THREE.BufferAttribute(
        new Float32Array(this.capacity*24*width),width).setUsage(THREE.DynamicDrawUsage))
    }
    const indices = []
    for (let i=0; i<this.capacity*24; i+=4) indices.push(i,i+1,i+3,i,i+3,i+2)
    this.geometry.setIndex(indices)
  }

  private rest?: Float32Array

  tint(piece: Piece, tint: THREE.Color, shake: number) {
    const range = this.ranges.get(piece)
    if (!range) return
    const {color,position} = this.geometry.attributes
    const rest = this.rest ??= new Float32Array(position.array)
    for (let i=range[0]; i<range[1]; i++) {
      color.setXYZ(i,tint.r,tint.g,tint.b)
      position.setX(i,rest[3*i]+shake)
      position.setZ(i,rest[3*i+2]-shake)
    }
    position.needsUpdate = true
    color.needsUpdate = true
  }

  // During a blast only the vertex positions and brightness change.
  contract(centers: ReadonlyMap<Piece,THREE.Vector3>, scale: number, glow: number) {
    const {position,color} = this.geometry.attributes
    const rest = this.rest ??= new Float32Array(position.array)
    for (const [piece,[start,end]] of this.ranges) {
      const p = centers.get(piece)!
      for (let i=start; i<end; i++) {
        position.setXYZ(i,p.x+(rest[3*i]-p.x)*scale,p.y+(rest[3*i+1]-p.y)*scale,p.z+(rest[3*i+2]-p.z)*scale)
        color.setXYZ(i,glow,glow,glow)
      }
    }
    for (const attr of [position,color]) {
      if (attr instanceof THREE.BufferAttribute) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,this.owners.length*12)
      }
      attr.needsUpdate = true
    }
  }

  update(cullOpaque = true) {
    this.rest = undefined
    this.reserve(this.tiles.size)
    this.owners.length = 0
    this.ranges.clear()
    const {position,normal,uv,color,contour} = this.geometry.attributes
    let index = 0
    surface(this.tiles, ({piece,position:p,glow},face,mask,corners) => {
      const [n,u,v] = faces[face]
      const {x,y,z} = p
      const half = unit*.5
      this.owners.push(piece)
      const range = this.ranges.get(piece)
      if (range) range[1] += 4
      else this.ranges.set(piece,[index,index+4])
      for (let i=0; i<4; i++) {
        const a = i&1, b = i>>1
        const du = a*2-1, dv = b*2-1
        position.setXYZ(index,
          x + half*(n[0]+du*u[0]+dv*v[0]),
          y + half*(n[1]+du*u[1]+dv*v[1]),
          z + half*(n[2]+du*u[2]+dv*v[2]))
        normal.setXYZ(index,...n)
        uv.setXY(index,(16+a*224)/256,1-(piece.color*256+240-b*224)/height)
        contour.setXYZW(index,a,b,mask,corners)
        color.setXYZ(index++,glow,glow,glow)
      }
    },cullOpaque)
    this.geometry.setDrawRange(0,this.owners.length*6)
    this.geometry.boundingSphere = null
    this.mesh.visible = index > 0
    for (const attr of Object.values(this.geometry.attributes)) {
      if (attr instanceof THREE.BufferAttribute) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,index*attr.itemSize)
      }
      attr.needsUpdate = true
    }
  }
}
