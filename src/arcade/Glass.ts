import type { ToppleLanding } from '../simulation/gameState'
import { inBlast, Overflow, SIZE } from './Overflow'

export const GLASS_BONUS = 500
const interval = 4
const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]]

export class Glass extends Overflow {
  // The base constructor calls reset before placing the first cubes.
  declare blocks: Set<number>
  private declare glassBroken: boolean

  override reset() {
    this.blocks = new Set()
    this.glassBroken = false
    super.reset()
    for (let i = 0; i < 4; i++) this.placeGlass()
  }

  private placeGlass() {
    const cells = this.freeCells()
    if (cells.length) this.blocks.add(cells[Math.floor(this.random() * cells.length)])
  }

  get tip() {
    const remaining = interval - this.moves % interval
    const next = remaining === 1 ? 'Glass next move' : 'Glass in ' + remaining + ' moves'
    if (!this.blocks.size) return next + (this.moves < 2 ? '  \u00b7  Swipe a cube to roll' : '')
    const count = this.blocks.size
    const label = count === 1 ? '1 glass block' : count + ' glass blocks'
    return label + '  \u00b7  ' + (remaining === 1 ? 'More next move' : 'Topple onto glass for +500')
  }

  override get empty() {
    return super.empty - this.blocks.size
  }

  protected override allowsCell(row: number, column: number) {
    return super.allowsCell(row, column) && !this.blocks.has(row * SIZE + column)
  }

  protected override allowsToppleCell(row: number, column: number) {
    return super.allowsCell(row, column)
  }

  breakGlass({ row, column }: ToppleLanding) {
    if (!this.blocks.delete(row * SIZE + column)) return
    this.glassBroken = true
    this.score += GLASS_BONUS
  }

  override resolveToppleMatches(landings: ToppleLanding[], ignored: number[] = [], sameMove: number[] = []) {
    // Also handle simulation without animation.
    for (const landing of landings) this.breakGlass(landing)
    // A shatter lets the fallen layers match each other once they reach the floor.
    const allowSameMoveMatches = this.glassBroken
    this.glassBroken = false
    return super.resolveToppleMatches(landings, ignored, sameMove, allowSameMoveMatches)
  }

  override detonate() {
    const blast = super.detonate()
    if (!blast) return null
    for (const cell of this.blocks) {
      if (!inBlast(Math.floor(cell / SIZE), cell % SIZE, blast.centers)) continue
      this.blocks.delete(cell)
      this.score += GLASS_BONUS
      blast.bonus += GLASS_BONUS
    }
    return blast
  }

  private canMove() {
    const heights = new Map<number, number>()
    for (const c of this.cubes) if (c.active) heights.set(c.row * SIZE + c.column, c.height)
    // A tower can always tip at least its top layer onto a shorter neighbor.
    return this.cubes.some(c => c.active && sides.some(([dr, dc]) => {
      const r = c.row + dr
      const col = c.column + dc
      const allowed = c.height > 1 ? this.allowsToppleCell(r, col) : this.allowsCell(r, col)
      return allowed && (heights.get(r * SIZE + col) ?? 0) < c.height
    }))
  }

  override finishTurn() {
    if (this.moves && this.moves % interval === 0) this.placeGlass()
    super.finishTurn()
    if (!this.gameOver && this.blocks.size && !this.canMove()) this.gameOver = true
  }
}
