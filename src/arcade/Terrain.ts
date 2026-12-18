import { solidFaces, type FaceId } from '../simulation/gameState'
import { Glass } from './Glass'
import { SIZE } from './Overflow'

export class Terrain extends Glass {
  private declare capped: Map<number, number>

  override reset() {
    this.capped = new Map()
    super.reset()
    // Reserve one exposed cube and a neighboring column for an opening topple.
    const empty = [...this.blocks, ...this.freeCells()]
    const edges = this.cubes.flatMap(cube => empty
      .filter(cell => Math.abs(cube.row - Math.floor(cell / SIZE)) + Math.abs(cube.column - cell % SIZE) === 1)
      .map(cell => ({ cube, cell })))
    const opening = edges[Math.floor(this.random() * edges.length)]
    if (!this.blocks.has(opening.cell)) {
      this.blocks.delete([...this.blocks][0])
      this.blocks.add(opening.cell)
    }
    const rest = [...this.blocks].filter(cell => cell !== opening.cell)
    // Keep the opening glass low enough for a two-cube tower to clear it.
    for (let i = 0; i < 2; i++) {
      const [cell] = rest.splice(Math.floor(this.random() * rest.length), 1)
      this.capped.set(cell, 1)
    }

    const pool = this.cubes.filter(c => c !== opening.cube)
    const count = 4 + Math.floor(this.random() * 3)
    for (let i = 0; i < count; i++) {
      const cube = i === 0 ? opening.cube : pool.splice(Math.floor(this.random() * pool.length), 1)[0]
      const offset = 1 + Math.floor(this.random() * 5)
      const color = (cube.faces.top + offset) % 6 as FaceId
      cube.stackLayers.push({ faces: solidFaces(color), initialTurns: [] })
      cube.height = 2
    }

    for (const cell of this.capped.keys()) {
      const color = Math.floor(this.random() * 6) as FaceId
      this.reuseInactiveCube(solidFaces(color), [], Math.floor(cell / SIZE), cell % SIZE)
    }
  }

  override get empty() {
    // Covered cubes and glass occupy the same board tile.
    return super.empty + [...this.blocks].filter(cell => this.capped.has(cell)).length
  }

  override glassLevel(cell: number) {
    return this.capped.get(cell) ?? 0
  }

  override spawn() {
    const ground = super.spawn()
    if (ground !== null) return ground
    const exposed = this.cubes.filter(c => c.active && !this.isCovered(c))
    if (!exposed.length) return null
    const low = Math.min(...exposed.map(c => c.height))
    const choices = exposed.filter(c => c.height === low)
    const target = choices[Math.floor(this.random() * choices.length)]
    target.stackLayers.push({ faces: solidFaces(this.drawColor()), initialTurns: [] })
    target.height++
    return target.id
  }

  protected override placeGlass() {
    if (!this.moves) return super.placeGlass()
    const sites = this.freeCells()
    const towers = this.cubes.filter(c => c.active && !this.isCovered(c))
    const index = Math.floor(this.random() * (sites.length + towers.length))
    if (index < sites.length) {
      const cell = sites[index]
      this.capped.delete(cell)
      this.blocks.add(cell)
      return cell
    }
    const tower = towers[index - sites.length]
    if (!tower) return undefined
    const cell = tower.row * SIZE + tower.column
    this.capped.set(cell, tower.height)
    this.blocks.add(cell)
    return cell
  }

  override finishTurn() {
    super.finishTurn()
    this.gameOver = this.movable === 0
  }
}
