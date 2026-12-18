import * as THREE from 'three'
import { BOARD_SIZE } from '../simulation/gameState'
import { cubeSize, type CubeState } from '../simulation/gameState'
import { tileToneAt } from '../audio/soundscape'
import { CUBE_SPACING, TILE_SIZE } from './theme'

export interface BoardBounds {
  minRow: number
  maxRow: number
  minColumn: number
  maxColumn: number
}

export class BoardView {
  fixedSize?: number
  readonly group = new THREE.Group()
  readonly targetFocus = new THREE.Vector3()

  private readonly boardWidth = BOARD_SIZE * CUBE_SPACING + 0.48
  private readonly boardBase: THREE.Mesh
  private readonly cellGeometry = new THREE.BoxGeometry(TILE_SIZE, 0.08, TILE_SIZE)
  private readonly tileMaterials = new Map<number, THREE.MeshStandardMaterial>()
  private readonly tileMeshes = new Map<number, THREE.InstancedMesh>()
  private readonly tileCounts = new Map<number, number>()
  private readonly tileCapacities = new Map<number, number>()
  private readonly tileMatrix = new THREE.Matrix4()
  private readonly renderer: THREE.WebGLRenderer
  private readonly floor: THREE.Mesh
  private tilesInitialized = false
  private bounds: BoardBounds = {
    minRow: 0,
    maxRow: BOARD_SIZE - 1,
    minColumn: 0,
    maxColumn: BOARD_SIZE - 1,
  }

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.renderer = renderer

    this.boardBase = new THREE.Mesh(
      new THREE.BoxGeometry(this.boardWidth, 0.28, this.boardWidth),
      new THREE.MeshStandardMaterial({ color: '#18233d', roughness: 0.78, metalness: 0.18 }),
    )
    this.boardBase.position.y = -0.18
    this.boardBase.receiveShadow = true
    this.group.add(this.boardBase)

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      // The floor must blend into the scene background at extreme zoom rather
      // than receiving lighting that reveals its edge as a horizontal band.
      new THREE.MeshBasicMaterial({ color: '#0b1020' }),
    )
    this.floor.rotation.x = -Math.PI / 2
    this.floor.position.y = -0.34
    this.floor.frustumCulled = false
    this.floor.receiveShadow = true
    scene.add(this.floor)
    scene.add(this.group)
  }

  positionFor(row: number, column: number): THREE.Vector3 {
    const offset = (BOARD_SIZE - 1) / 2
    return new THREE.Vector3(
      (column - offset) * CUBE_SPACING,
      0.59,
      (row - offset) * CUBE_SPACING,
    )
  }

  get boardBounds(): BoardBounds {
    return { ...this.bounds }
  }

  coverVisibleFloor(focus: THREE.Vector3, viewHeight: number, aspect: number): void {
    const visibleWidth = viewHeight * Math.max(aspect, 1)
    const coverage = Math.max(80, visibleWidth, viewHeight) * 3.5
    this.floor.position.x = focus.x
    this.floor.position.z = focus.z
    this.floor.scale.set(coverage / 4000, coverage / 4000, 1)
  }

  sync(cubes: readonly CubeState[], reset = false): void {
    if (reset) {
      for (const mesh of this.tileMeshes.values()) mesh.count = 0
      this.tileCounts.clear()
      this.tilesInitialized = false
      this.bounds = {
        minRow: 0,
        maxRow: BOARD_SIZE - 1,
        minColumn: 0,
        maxColumn: BOARD_SIZE - 1,
      }
    }

    const previousBounds = { ...this.bounds }
    if (this.fixedSize) {
      this.bounds = { minRow: 0, minColumn: 0, maxRow: this.fixedSize - 1, maxColumn: this.fixedSize - 1 }
    }
    for (const cube of this.fixedSize ? [] : cubes) {
      if (!cube.active) continue
      this.bounds.minRow = Math.min(this.bounds.minRow, cube.row - 1)
      this.bounds.maxRow = Math.max(this.bounds.maxRow, cube.row + cubeSize(cube))
      this.bounds.minColumn = Math.min(this.bounds.minColumn, cube.column - 1)
      this.bounds.maxColumn = Math.max(this.bounds.maxColumn, cube.column + cubeSize(cube))
    }

    if (!this.tilesInitialized) {
      this.addTileRectangle(this.bounds)
      this.tilesInitialized = true
    } else {
      this.addNewTileEdges(previousBounds)
    }

    const minPosition = this.positionFor(this.bounds.minRow, this.bounds.minColumn)
    const maxPosition = this.positionFor(this.bounds.maxRow, this.bounds.maxColumn)
    const width = (this.bounds.maxColumn - this.bounds.minColumn + 1) * CUBE_SPACING + 0.28
    const depth = (this.bounds.maxRow - this.bounds.minRow + 1) * CUBE_SPACING + 0.28
    this.boardBase.position.x = (minPosition.x + maxPosition.x) / 2
    this.boardBase.position.z = (minPosition.z + maxPosition.z) / 2
    this.boardBase.scale.set(width / this.boardWidth, 1, depth / this.boardWidth)
    this.targetFocus.set(this.boardBase.position.x, 0, this.boardBase.position.z)
  }

  dispose(): void {
    this.cellGeometry.dispose()
    this.boardBase.geometry.dispose()
    disposeMaterial(this.boardBase.material)
    this.floor.geometry.dispose()
    disposeMaterial(this.floor.material)
    for (const material of this.tileMaterials.values()) {
      material.map?.dispose()
      material.dispose()
    }
    this.tileMaterials.clear()
    this.tileMeshes.clear()
    this.tileCounts.clear()
    this.tileCapacities.clear()
  }

  private addNewTileEdges(previous: BoardBounds): void {
    // Top and bottom include the expanded columns, covering each new corner once.
    if (this.bounds.minRow < previous.minRow) {
      this.addTileRectangle({
        minRow: this.bounds.minRow,
        maxRow: previous.minRow - 1,
        minColumn: this.bounds.minColumn,
        maxColumn: this.bounds.maxColumn,
      })
    }
    if (this.bounds.maxRow > previous.maxRow) {
      this.addTileRectangle({
        minRow: previous.maxRow + 1,
        maxRow: this.bounds.maxRow,
        minColumn: this.bounds.minColumn,
        maxColumn: this.bounds.maxColumn,
      })
    }
    // Left and right only cover the old rows, avoiding duplicate corner tiles.
    if (this.bounds.minColumn < previous.minColumn) {
      this.addTileRectangle({
        minRow: previous.minRow,
        maxRow: previous.maxRow,
        minColumn: this.bounds.minColumn,
        maxColumn: previous.minColumn - 1,
      })
    }
    if (this.bounds.maxColumn > previous.maxColumn) {
      this.addTileRectangle({
        minRow: previous.minRow,
        maxRow: previous.maxRow,
        minColumn: previous.maxColumn + 1,
        maxColumn: this.bounds.maxColumn,
      })
    }
  }

  private addTileRectangle(bounds: BoardBounds): void {
    for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
      for (let column = bounds.minColumn; column <= bounds.maxColumn; column += 1) {
        this.addTile(row, column)
      }
    }
  }

  private addTile(row: number, column: number): void {
    const paletteIndex = tileToneAt(row, column).paletteIndex
    const count = this.tileCounts.get(paletteIndex) ?? 0
    const mesh = this.tileMeshFor(paletteIndex, count + 1)
    const offset = (BOARD_SIZE - 1) / 2
    this.tileMatrix.makeTranslation(
      (column - offset) * CUBE_SPACING,
      0.005,
      (row - offset) * CUBE_SPACING,
    )
    mesh.setMatrixAt(count, this.tileMatrix)
    mesh.count = count + 1
    mesh.instanceMatrix.needsUpdate = true
    this.tileCounts.set(paletteIndex, count + 1)
  }

  private tileMeshFor(paletteIndex: number, requiredCapacity: number): THREE.InstancedMesh {
    const existing = this.tileMeshes.get(paletteIndex)
    const capacity = this.tileCapacities.get(paletteIndex) ?? 0
    if (existing && requiredCapacity <= capacity) return existing

    const nextCapacity = Math.max(64, capacity * 2, requiredCapacity)
    const mesh = new THREE.InstancedMesh(
      this.cellGeometry,
      this.tileMaterialForPalette(paletteIndex),
      nextCapacity,
    )
    mesh.count = this.tileCounts.get(paletteIndex) ?? 0
    mesh.receiveShadow = true
    if (existing) {
      for (let index = 0; index < existing.count; index += 1) {
        existing.getMatrixAt(index, this.tileMatrix)
        mesh.setMatrixAt(index, this.tileMatrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      this.group.remove(existing)
    }
    this.group.add(mesh)
    this.tileMeshes.set(paletteIndex, mesh)
    this.tileCapacities.set(paletteIndex, nextCapacity)
    return mesh
  }

  private tileMaterialForPalette(paletteIndex: number): THREE.MeshStandardMaterial {
    const cached = this.tileMaterials.get(paletteIndex)
    if (cached) return cached

    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 192
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas note textures are unavailable.')

    const hue = 213 + (paletteIndex % 7) * 4
    context.fillStyle = `hsl(${hue} 36% 14%)`
    context.fillRect(0, 0, 192, 192)
    context.strokeStyle = 'rgba(139, 193, 230, 0.18)'
    context.lineWidth = 7
    context.strokeRect(8, 8, 176, 176)

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.82,
      metalness: 0.12,
    })
    this.tileMaterials.set(paletteIndex, material)
    return material
  }
}

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  for (const entry of Array.isArray(material) ? material : [material]) entry.dispose()
}
