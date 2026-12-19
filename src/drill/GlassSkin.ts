import * as THREE from 'three'
import { CUBE_SIZE as unit } from '../render/theme'

// Emit only the skin of touching glass. Each quad carries the four edges
// that still need a highlight, so even concave corners have no interior lines.
export function createGlassSkin(size: number, warns: (cell:number) => boolean = () => false) {
  const capacity = size * size * 36
  const positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
  const uv = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2)
  const borders = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4)
  const warning = new THREE.BufferAttribute(new Float32Array(capacity), 1)
  const pulse = {value:0}, shake = {value:0}
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('uv', uv)
  geometry.setAttribute('borders', borders)
  geometry.setAttribute('warning', warning)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {pulse,shake},
    vertexShader: `
      attribute float warning;
      uniform float shake;
      uniform float pulse;
      varying float glow;
      attribute vec4 borders;
      varying vec4 edge;
      varying vec3 point;
      void main() {
        edge = vec4(uv, 1.0 - uv) + borders;
        point = position;
        glow = warning * pulse;
        vec3 offset = vec3(shake,0.,-shake) * warning;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position + offset, 1.0);
      }`,
    fragmentShader: `
      varying float glow;
      varying vec4 edge;
      varying vec3 point;
      void main() {
        float d = min(min(edge.x,edge.y),min(edge.z,edge.w));
        float aa = max(fwidth(d), .001);
        float rim = 1.0 - smoothstep(.032-aa*.5, .032+aa*.5, d);
        float stripe = abs(fract(dot(point, vec3(.32,-.51,.23))) - .5);
        float glint = 1.0 - smoothstep(.035,.05,stripe);
        vec4 pane = mix(vec4(.18,.72,1.,.32),vec4(.88,1.,1.,.62),glint);
        float light = glow * (.55 + .45 * (1. - smoothstep(.03,.24,d)));
        pane = mix(pane,vec4(.88,1.,1.,.94),light);
        gl_FragColor = mix(pane,vec4(.62,.95,1.,1.),rim);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  let count = 0

  function quad(p: THREE.Vector3, a: number[], b: number[], edges: number[]) {
    for (const i of [0,1,3,0,3,2]) {
      const u = i & 1, v = i >> 1
      positions.setXYZ(count,
        p.x + unit * (a[0]*u + b[0]*v),
        p.y + unit * (a[1]*u + b[1]*v),
        p.z + unit * (a[2]*u + b[2]*v))
      uv.setXY(count,u,v)
      borders.setXYZW(count++,edges[0],edges[1],edges[2],edges[3])
    }
  }

  const corner = new THREE.Vector3()
  function add(cell: number, pos: THREE.Vector3, neighbor: (cell: number) => THREE.Vector3 | undefined) {
    const same = (index: number) => Math.abs((neighbor(index)?.y ?? Infinity) - pos.y) < .0001
    const west = Number(cell % size !== 0 && same(cell-1))
    const east = Number(cell % size !== size-1 && same(cell+1))
    const north = Number(same(cell-size)), south = Number(same(cell+size))
    const danger = warns(cell)
    if (!(west || east || north || south || danger)) return false
    const start = count
    const origin = (x: number,y: number,z: number) => corner.set(x,y,z).multiplyScalar(unit/2).add(pos)
    quad(origin(-1,1,1),[1,0,0],[0,0,-1],[west,south,east,north])
    quad(origin(-1,-1,-1),[1,0,0],[0,0,1],[west,north,east,south])
    // Continue a side highlight only where the adjacent side is also exposed.
    if (!south) quad(origin(-1,-1,1),[1,0,0],[0,1,0],
      [west && +!same(cell+size-1),0,east && +!same(cell+size+1),0])
    if (!north) quad(origin(1,-1,-1),[-1,0,0],[0,1,0],
      [east && +!same(cell-size+1),0,west && +!same(cell-size-1),0])
    if (!east) quad(origin(1,-1,1),[0,0,-1],[0,1,0],
      [south && +!same(cell+size+1),0,north && +!same(cell-size+1),0])
    if (!west) quad(origin(-1,-1,-1),[0,0,1],[0,1,0],
      [north && +!same(cell-size-1),0,south && +!same(cell+size-1),0])
    warning.array.fill(Number(danger),start,count)
    return true
  }

  function finish() {
    geometry.setDrawRange(0,count)
    mesh.visible = count > 0
    geometry.boundingSphere = null
    if (count) positions.needsUpdate = uv.needsUpdate = borders.needsUpdate = warning.needsUpdate = true
    count = 0
  }
  finish()
  function setWarning(brightness:number, offset:number) {
    pulse.value = brightness
    shake.value = offset
  }
  return { mesh, add, finish, setWarning, dispose() {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
  } }
}
