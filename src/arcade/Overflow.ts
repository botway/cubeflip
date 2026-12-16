import { CubeFlipGame, isMonochromeStack, solidFaces, type FaceId, type FlipDirection } from '../simulation/gameState'

export const SIZE = 6

export function inBlast(row: number, column: number, centers: { row: number; column: number }[]) {
  return centers.some(origin => Math.abs(row - origin.row) <= 1 && Math.abs(column - origin.column) <= 1)
}

export class Overflow extends CubeFlipGame {
  // Without a picked layer, programmatic flips use the original top-color rule.
  level?: number

  protected override selectedLevel() {
    return this.level
  }

  declare next: FaceId[]
  declare combo: number
  private declare turnStart: number
  private declare cascade: number
  private declare toppleBonus: boolean
  declare spawning: boolean

  override reset() {
    this.level = undefined
    this.cubes = []
    this.score = this.moves = this.combo = this.turnStart = 0
    this.gameOver = this.spawning = this.toppleBonus = false
    this.cascade = 1
    this.next = Array.from({ length: 3 }, () => this.color())
    for (let i = 0; i < 12; i++) this.spawn()
    this.spawning = false
  }

  private color(): FaceId {
    return Math.floor(this.random() * 6) as FaceId
  }

  protected override allowsCell(row: number, column: number) {
    return row >= 0 && row < SIZE && column >= 0 && column < SIZE
  }

  // Wait for all player-created cascades and blasts before allocating the new cube.
  protected override maybeSpawnCube() { return null }
  protected override promoteStackIfReady() { return undefined }

  override flip(id: number, direction: FlipDirection) {
    this.turnStart = this.score
    this.toppleBonus = this.cubes[id]?.height > 1
    this.cascade = 1
    return super.flip(id, direction)
  }

  override resolveCascadeMatches(ids: number[], ignored: number[] = []) {
    this.cascade++
    return super.resolveCascadeMatches(ids, ignored)
  }

  get matchCombo() {
    return this.spawning ? 1 : Math.min(5, this.combo + 1)
  }

  protected override mergePoints(layers: number) {
    const multiplier = this.matchCombo * (!this.spawning && this.toppleBonus ? 2 : 1)
    return layers * 100 * multiplier * this.cascade
  }

  get empty() {
    return SIZE * SIZE - this.cubes.filter(c => c.active).length
  }

  protected freeCells() {
    const occupied = new Set(this.cubes.filter(c => c.active).map(c => c.row * SIZE + c.column))
    return Array.from({ length: SIZE * SIZE }, (_, i) => i).filter(i =>
      !occupied.has(i) && this.allowsCell(Math.floor(i / SIZE), i % SIZE))
  }

  spawn() {
    const free = this.freeCells()
    if (!free.length) return null
    this.spawning = true
    this.cascade = 1
    const cell = free[Math.floor(this.random() * free.length)]
    const color = this.next.shift()!
    this.next.push(this.color())
    return this.reuseInactiveCube(solidFaces(color), [], Math.floor(cell / SIZE), cell % SIZE).id
  }

  detonate() {
    const centers = this.cubes.filter(c => c.active && c.height >= 8 && isMonochromeStack(c))
    if (!centers.length) return null
    const cleared = this.cubes.filter(c => c.active && inBlast(c.row, c.column, centers))
    let bonus = 0
    for (const cube of cleared) {
      bonus += centers.includes(cube) ? 2000 : 100 * cube.height
      cube.active = false
    }
    this.score += bonus
    return { centers, ids: cleared.map(c => c.id), bonus }
  }

  finishTurn() {
    this.spawning = false
    this.combo = this.score > this.turnStart ? Math.min(5, this.combo + 1) : 0
    this.gameOver = this.empty === 0
  }
}
