import type { FaceId, FlipDirection } from '../simulation/gameState'

export const SIZE = 5
export const BASE_LAYERS = 1
export const CEILING = 7
export const FLOOR_INTERVAL = 2
export const GLASS_INTERVAL = 4 // Successful flips per new glass block. Set to 0 to disable respawns.
export const palette: readonly FaceId[] = [0, 1, 2, 3, 4]
export const FLOOR_GOAL = 6
export const AREA = SIZE ** 2
export type Power = 'cross' | 'bomb'
export type Piece = { color: FaceId; power?: Power; glass?: true }
export type Spot = { cell: number; level: number }
export const row = (cell: number) => Math.floor(cell / SIZE)
export const col = (cell: number) => cell % SIZE
const offsets = { east: 1, west: -1, north: -SIZE, south: SIZE }
const directions = Object.keys(offsets) as FlipDirection[]

function neighbor(cell: number, dir: FlipDirection) {
  const next = cell + offsets[dir]
  if (next < 0 || next >= AREA || Math.abs(col(next) - col(cell)) > 1) return -1
  return next
}

export class Drill {
  columns: Piece[][] = []
  blocks = new Set<number>()
  moves = 0
  private riseCell: number | null = null
  score = 0
  private clearedFloor = new Set<number>()
  private random = Math.random
  get floorHits() { return this.clearedFloor.size }
  stage = 0

  constructor(random = Math.random) { this.reset(random) }

  reset(random = this.random) {
    this.random = random
    this.clearedFloor.clear()
    this.stage++
    this.moves = 0
    this.lastFloorMove = 0
    this.lastGlassMove = 0
    this.riseCell = null
    const color = () => palette[Math.floor(random() * palette.length)]
    this.columns = Array.from({ length: AREA }, () => [{ color: color() }])
    const take = (cells: number[]) => cells.splice(Math.floor(random() * cells.length), 1)[0]
    const raise = (cell: number) => {
      const column = this.columns[cell]
      const previous = column.at(-1)!.color
      column.push({ color: (previous + 1 + Math.floor(random() * (palette.length - 1))) % palette.length as FaceId })
    }

    // Reserve a level flip into a gap between two matching cubes.
    const vertical = random() < .5
    const stride = vertical ? SIZE : 1
    const start = Math.floor(random() * SIZE) * (vertical ? 1 : SIZE)
      + Math.floor(random() * (SIZE - 3)) * stride
    const line = [0,1,2,3].map(i => start + i * stride)
    const free = this.columns.map((_,i) => i).filter(i => !line.includes(i))
    const match = color()
    for (const cell of [line[0],line[2],line[3]]) {
      const base = this.columns[cell][0]
      if (base.color === match) base.color = (match + 1) % palette.length as FaceId
      this.columns[cell].push({ color: match })
    }
    const raised: number[] = []
    for (let i=0; i<Math.round(AREA / 2) - 3; i++) {
      const cell = take(free)
      raise(cell)
      raised.push(cell)
    }
    for (let i=0; i<Math.round(AREA / 6); i++) raise(take(raised))
    // Extend beneath the generated surface without changing the opening move.
    for (const column of this.columns) {
      for (let i = 1; i < BASE_LAYERS; i++) {
        const choices = palette.filter(c => c !== column[0].color)
        column.unshift({ color: choices[Math.floor(random() * choices.length)] })
      }
    }
    this.blocks.clear()
    this.blocks.add(take(free))
    this.blocks.add(take(raised))
    // Bury two pieces away from the guaranteed opening, one at each depth.
    const tall = raised.concat(this.columns.flatMap((column, i) =>
      column.length === BASE_LAYERS + 2 ? [i] : []))
    for (const level of [0, 1]) {
      const options = tall.filter(i => !this.blocks.has(i) && this.columns[i].length > level + 1)
      const cell = take(options)
      this.blocks.add(cell)
      this.columns[cell][level].glass = true
    }
  }

  glassLevel(cell: number) {
    const column = this.columns[cell]
    const buried = column.findIndex(p => p.glass)
    return buried < 0 ? column.length : buried
  }

  exposed(cell: number) {
    return this.blocks.has(cell) && this.glassLevel(cell) >= this.columns[cell].length - 1
  }

  positions() {
    const spots = new Map<Piece, Spot>()
    this.columns.forEach((column, cell) => column.forEach((piece, level) => spots.set(piece, { cell, level })))
    return spots
  }

  destination({ cell, level }: Spot, dir: FlipDirection) {
    const source = this.columns[cell]
    const next = neighbor(cell, dir)
    if (!source?.[level] || next < 0 || (this.blocks.has(cell) && level <= this.glassLevel(cell))) return -1
    const height = this.columns[next].length + Number(this.blocks.has(next) && this.glassLevel(next) === this.columns[next].length)
    const climb = level === source.length - 1 && height === level + 1 && !this.exposed(next)
    return height <= level || climb ? next : -1
  }

  blockingGlass(spot: Spot, dir: FlipDirection) {
    if (this.blocks.has(spot.cell) && spot.level <= this.glassLevel(spot.cell)) return spot.cell
    const next = neighbor(spot.cell, dir)
    if (next >= 0 && this.exposed(next) && spot.level === this.glassLevel(next)) return next
    return null
  }

  flip(spot: Spot, dir: FlipDirection) {
    const next = this.destination(spot, dir)
    if (next < 0) return null
    const source = this.columns[spot.cell]
    const [piece] = source.splice(spot.level, 1)
    const shattered = this.exposed(next) && this.blocks.delete(next)
    if (shattered && this.columns[next].at(-1)?.glass) this.columns[next].pop()
    const dropped = this.columns[next].length < spot.level
    this.columns[next].push(piece)
    this.moves++
    this.riseCell = spot.cell
    if (shattered) this.score += 500
    const fallen = source.slice(spot.level)
    const seeds = [piece, ...fallen]
    const impacts = fallen.length && source[spot.level - 1]?.glass ? [spot.cell] : []
    return { piece, next, shattered, seeds, drops: dropped ? seeds : fallen, impacts }
  }

  // Resolve only after the falling cubes have visually reached the glass.
  breakImpacts(cells: number[], seeds: Piece[], drops: Piece[]) {
    let count = 0
    for (const cell of cells) {
      const column = this.columns[cell]
      const level = this.glassLevel(cell)
      if (!column[level]?.glass || !column[level + 1] || !this.blocks.delete(cell)) continue
      column.splice(level, 1)
      for (const piece of column.slice(level)) {
        if (!seeds.includes(piece)) seeds.push(piece)
        if (!drops.includes(piece)) drops.push(piece)
      }
      count++
    }
    this.score += count * 500
    return count
  }

  // Resolve once after all falling cubes have settled. A lift isn't a landing.
  raiseColumn() {
    const cell = this.riseCell
    if (cell === null) return null
    this.riseCell = null
    const color = palette[Math.floor(this.random() * palette.length)]
    const piece = { color }
    this.columns[cell].unshift(piece)
    return { cell, color, piece, seeds: this.columns[cell] }
  }

  get height() { return Math.max(...this.columns.map(column => column.length - Number(!!column.at(-1)?.glass))) }
  get atCeiling() { return this.height >= CEILING }
  get untilFloor() { return FLOOR_INTERVAL - this.moves % FLOOR_INTERVAL }

  private lastFloorMove = 0
  raiseFloor() {
    if (this.moves <= this.lastFloorMove || this.moves % FLOOR_INTERVAL !== 0) return null
    this.lastFloorMove = this.moves
    // A scheduled floor adds pressure without starting a match.
    for (const column of this.columns) {
      column.unshift({ color: palette[Math.floor(this.random() * palette.length)] })
    }
    this.addGlass(true)
    const cell = Math.floor(AREA / 2)
    return { floor: true, cell, color: this.columns[cell][0].color, seeds: [] as Piece[] }
  }

  private lastGlassMove = 0
  addGlass(rising = false) {
    if (GLASS_INTERVAL <= 0 || this.lastGlassMove === this.moves || !this.moves || this.moves % GLASS_INTERVAL) return
    const bury = rising && (this.moves / GLASS_INTERVAL) % 2 === 1
    if (rising && !bury) return
    const candidates = this.columns.map((_, cell) => cell)
      .filter(cell => !this.blocks.has(cell) && this.columns[cell].length > 0)
    while (candidates.length) {
      const [cell] = candidates.splice(Math.floor(this.random() * candidates.length), 1)
      this.blocks.add(cell)
      if (bury) this.columns[cell][0].glass = true
      if (!this.stuck) {
        this.lastGlassMove = this.moves
        return
      }
      if (bury) delete this.columns[cell][0].glass
      this.blocks.delete(cell)
    }
  }

  get stuck() {
    if (this.columns.some((column, cell) => column.length &&
      directions.some(dir => this.destination({ cell, level: column.length - 1 }, dir) >= 0))) return false
    return !this.columns.some((column, cell) => column.some((piece, level) => {
      if (piece.glass) return false
      const visible = (level === column.length - 1 && !this.exposed(cell)) ||
        directions.some(dir => {
          const next = neighbor(cell, dir)
          return next < 0 || (this.columns[next].length <= level && !(this.blocks.has(next) && this.glassLevel(next) === level))
        })
      return visible && !!this.wave([piece], [], 2)
    }))
  }

  matchWave(turn: { seeds: Piece[]; drops: Piece[] }) {
    return this.wave(turn.seeds, turn.drops, 2)
  }

  tap(piece: Piece) {
    const wave = this.wave([piece], [], 2)
    if (wave) this.moves++
    return wave
  }

  // Check groups connected to moved or newly inserted cubes.
  wave(seeds: Piece[], drops: Piece[] = [], minimum = 3) {
    const spots = this.positions()
    const visited = new Set<Piece>()
    const cleared = new Set<Piece>()
    const created = new Map<Piece, Power>()
    const broken = new Set<number>()
    // A horizontal roll can match, but only a vertical drop delivers an impact.
    for (const seed of drops) {
      const spot = spots.get(seed)
      if (!spot) continue
      if (seed.power) cleared.add(seed)
      const support = this.columns[spot.cell][spot.level - 1]
      if (support?.power) cleared.add(support)
    }
    for (const seed of seeds) {
      if (seed.glass || !spots.has(seed) || visited.has(seed)) continue
      const group = new Set([seed])
      for (const piece of group) {
        visited.add(piece)
        const { cell, level } = spots.get(piece)!
        const adjacent = directions.map(dir => this.columns[neighbor(cell, dir)]?.[level])
        adjacent.push(this.columns[cell][level - 1], this.columns[cell][level + 1])
        for (const other of adjacent) {
          if (other && !other.glass && other.color === seed.color) group.add(other)
        }
      }
      if (group.size < minimum) continue
      const anchor = group.size > 3 && [...group].find(p => !p.power)
      if (anchor) created.set(anchor, group.size === 4 ? 'cross' : 'bomb')
      for (const piece of group) if (piece !== anchor) cleared.add(piece)
    }
    if (!cleared.size) return null

    // Set iteration includes newly triggered charges, once each.
    for (const piece of cleared) {
      const { cell, level } = spots.get(piece)!
      if (!piece.power) continue
      const hits = (target: number, height: number) => {
        const dx = Math.abs(col(target) - col(cell))
        const dz = Math.abs(row(target) - row(cell))
        const dy = Math.abs(height - level)
        return piece.power === 'cross' ? dy === 0 && (!dx || !dz) : Math.max(dx, dy, dz) <= 1
      }
      for (const [other, pos] of spots) {
        if (!other.glass && hits(pos.cell, pos.level)) cleared.add(other)
      }
      for (const cap of this.blocks) {
        if (hits(cap, this.glassLevel(cap))) broken.add(cap)
      }
    }
    for (const p of cleared) created.delete(p)
    return { cleared, created, broken }
  }

  collapse(wave: NonNullable<ReturnType<Drill['wave']>>, chain: number, minimum = BASE_LAYERS) {
    for (const cap of wave.broken) this.blocks.delete(cap)
    for (const [p, power] of wave.created) p.power = power
    const fallen: Piece[] = []
    const lifted: Piece[] = []
    const previous = this.columns
    this.columns = previous.map((column, cell) => column.filter(p =>
      p.glass ? !wave.broken.has(cell) : !wave.cleared.has(p)))
    this.columns.forEach((column, cell) => {
      if (!column.length && previous[cell].length) this.clearedFloor.add(cell)
      const missing = minimum - column.length
      if (missing > 0) column.unshift(...Array<Piece>(missing))
    })
    for (let level = minimum - 1; level >= 0; level--) {
      this.columns.forEach((column, cell) => {
        if (column[level]) return
        const adjacent = directions.map(dir => this.columns[neighbor(cell, dir)]?.[level]?.color)
        const options = palette.filter(c => c !== column[level + 1]?.color)
        const unused = options.filter(c => !adjacent.includes(c))
        const choices = unused.length ? unused : options
        column[level] = { color: choices[Math.floor(this.random() * choices.length)] }
        lifted.push(column[level])
      })
    }
    // Only actual downward motion can trigger a landing or a powerup.
    previous.forEach((column, cell) => {
      const current = this.columns[cell]
      column.forEach((piece, i) => {
        if (piece.glass || wave.cleared.has(piece)) return
        const level = current.indexOf(piece)
        if (level < i) fallen.push(piece)
        if (level > i) lifted.push(piece)
      })
    })
    this.score += wave.cleared.size * 100 * chain + wave.broken.size * 500
    const impacts = [...this.blocks].filter(cell => {
      const column = this.columns[cell]
      const level = this.glassLevel(cell)
      const landing = column[level + 1]
      // Moving down together with the same support isn't a new impact.
      return landing && fallen.includes(landing) &&
        previous[cell][previous[cell].indexOf(landing) - 1] !== column[level]
    })
    return { seeds: [...fallen, ...lifted], drops: fallen, impacts }
  }
}
