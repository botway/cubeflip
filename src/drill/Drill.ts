import { moveSlabs } from './slabs'
import type { FaceId, FlipDirection } from '../simulation/gameState'

export const SIZE = 5
export const BASE_LAYERS = 1
export const CEILING = 8
export const FLOOR_INTERVAL = 2
export const CUBE_SLABS = true
export const RIGID_SLAB_FLIP = true
export const GLASS_BLOCKS_BELOW = false
export const GLASS_INTERVAL = 1 // Moves per glass spawn on column pushes. Zero disables these.
export const GLASS_PER_FLOOR = 3 // Independent of column pushes. Zero disables floor glass.
export const GLASS_CHUNK_SIZE = 3 // Target connected group size. One scatters individual blocks.

// Minimum connected group sizes. Keep cascade >= 2 so refills can settle.
export const MIN_MATCH = {
  tap: 2,
  flip: 2,
  cascade: 2,
  columnPush: 2,
  cross: 4,
  bomb: 5,
}

// Relative reduction in a matching color's weight (0 = random, 1 = avoid).
export const SAME_LEVEL_AVOIDANCE = 0.55
export const VERTICAL_AVOIDANCE = 0.55
export const CASCADE_AVOIDANCE = 0.85

export const palette: readonly FaceId[] = [0, 1, 2, 3, 4, 5]
export const FLOOR_GOAL = 6
export const AREA = SIZE ** 2
export type Power = 'cross' | 'bomb'
export type Piece = { color: FaceId; power?: Power; glass?: true; gap?: true }
export type Spot = { cell: number; level: number }
export type Roll = { targets: Map<Piece, Spot>; pivot: Spot; dx: number; dz: number; lift: number; slide?: boolean }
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
  cubeSlabs = CUBE_SLABS
  rigidFlip = false

  setCubeSlabs(enabled: boolean) {
    if (this.cubeSlabs && !enabled) {
      this.columns = moveSlabs(this.columns, this.blocks, SIZE, new Set(), undefined, false).columns
    }
    this.cubeSlabs = enabled
  }

  glassBlocksBelow = GLASS_BLOCKS_BELOW
  columns: Piece[][] = []
  blocks = new Set<number>()
  moves = 0
  private riseCell: number | null = null
  score = 0
  private clearedFloor = new Set<number>()
  private random = Math.random
  get floorHits() { return this.clearedFloor.size }
  stage = 0

  private readonly glassInterval: number

  constructor(random = Math.random, glassInterval: number = GLASS_INTERVAL) {
    this.glassInterval = glassInterval
    this.reset(random)
  }

  reset(random = this.random) {
    this.random = random
    this.clearedFloor.clear()
    this.stage++
    this.moves = 0
    this.lastFloorMove = 0
    this.glassSpawned = 0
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

  columnHeight(cell: number) {
    // Embedded glass already occupies a slot. Only an external cap adds one.
    const length = this.columns[cell].length
    return length + Number(this.blocks.has(cell) && this.glassLevel(cell) === length)
  }

  exposed(cell: number) {
    return this.blocks.has(cell) && this.glassLevel(cell) >= this.columns[cell].length - 1
  }

  positions() {
    const spots = new Map<Piece, Spot>()
    this.columns.forEach((column, cell) => column.forEach((piece, level) => !piece.gap && spots.set(piece, { cell, level })))
    return spots
  }

  movingSlab(spot: Spot) {
    return this.connectedSlab(spot,this.rigidFlip)
  }

  ceilingWarnings() {
    const warnings = new Set<Piece>()
    this.columns.forEach((column,cell) => {
      const level = this.columnHeight(cell)-1
      const top = column[level]
      if (level < CEILING-2 || !top || top.glass || warnings.has(top)) return
      const slab = this.connectedSlab({cell,level},true)
      if (slab) for (const piece of slab.keys()) warnings.add(piece)
    })
    return warnings
  }

  private connectedSlab(spot: Spot, includeNeighbors: boolean) {
    const first = this.columns[spot.cell]?.[spot.level]
    if (!first || first.glass || first.gap) return
    const group = new Map<Piece,Spot>([[first,spot]])
    if (!this.cubeSlabs || !includeNeighbors) return group
    const add = (cell:number, level:number) => {
      const p = this.columns[cell]?.[level]
      if (p && !p.glass && !p.gap && p.color === first.color && !group.has(p)) group.set(p,{cell,level})
    }
    for (const {cell,level} of group.values()) {
      for (const d of directions) add(neighbor(cell,d),level)
      add(cell,level+1)
      add(cell,level-1)
    }
    return group
  }

  // undefined delegates to the single-cube rules. null means a blocked slab.
  private planRoll(spot: Spot, dir: FlipDirection): Roll | null | undefined {
    const group = this.movingSlab(spot)
    if (!group || group.size === 1) return
    const step = offsets[dir]
    const dx = Math.abs(step) === 1 ? step : 0
    const dz = dx ? 0 : step/SIZE
    const forward = (cell:number) => col(cell)*dx + row(cell)*dz
    const members = [...group.values()]
    const front = Math.max(...members.map(s => forward(s.cell)))
    const base = Math.min(...members.map(s => s.level))
    const pivot = {cell:members.find(s => forward(s.cell) === front)!.cell,level:base}
    const targets = new Map<Piece,Spot>()
    let lift = 0
    for (const [piece,{cell,level}] of group) {
      if (this.glassBlocksBelow && this.blocks.has(cell) && level < this.glassLevel(cell)) return null
      const back = front-forward(cell), up = level-base
      const distance = back+1+up
      const target = cell+step*distance
      if (target<0 || target>=AREA || forward(target)!==forward(cell)+distance) return null
      targets.set(piece,{cell:target,level:base+back})
      const stepCube = this.columns[target][base]
      if (!back && stepCube && !stepCube.gap && !stepCube.glass) lift = 1
    }
    // A bar pulled broadside has the same footprint after a quarter turn.
    // Under an overhang it can slide straight out without swinging upward.
    if (!lift && members.every(s => s.level === base && forward(s.cell) === front)) {
      const occupied = (cell:number, level:number) =>
        (this.blocks.has(cell) && this.glassLevel(cell) === level) ||
        !!(this.columns[cell][level] && !this.columns[cell][level].gap)
      if (members.some(({cell}) => occupied(cell+step,base))) return null
      if (members.some(({cell}) => occupied(cell,base+1) || occupied(cell+step,base+1))) {
        return {targets,pivot,dx,dz,lift,slide:true}
      }
    }
    if (lift) {
      for (const {cell,level} of members) {
        const above = this.columns[cell][level+1]
        if (above && !above.gap && !group.has(above)) return null
        if (this.blocks.has(cell) && this.glassLevel(cell) === level+1) return null
      }
      for (const target of targets.values()) {
        if (target.level === base && this.blocks.has(target.cell) && this.glassLevel(target.cell) === base) return null
        target.level++
      }
    }
    for (const {cell,level} of members) {
      const back = front-forward(cell), up = level-base
      // Test rotating unit squares in the swipe plane on both sets of axes.
      // Face contact is allowed, penetration during the swing is blocked.
      for (let i=1; i<=36; i++) {
        const angle = i*Math.PI/72, c = Math.cos(angle), s = Math.sin(angle)
        const x = back+.5 - (back+.5)*c + (up+.5)*s
        const y = base+lift-.5 + (back+.5)*s + (up+.5)*c
        const limit = (1+c+s)/2 - 1e-7
        for (let j=Math.ceil(x-limit); j<=x+limit; j++) {
          const other = cell+step*j
          if (!this.columns[other] || forward(other)!==forward(cell)+j) continue
          for (let h=Math.ceil(y-limit); h<=y+limit; h++) {
            const p = this.columns[other][h]
            if (p ? p.gap || group.has(p) : !this.blocks.has(other) || this.glassLevel(other)!==h) continue
            const a = j-x, b = h-y
            if (Math.abs(a*c-b*s)<limit && Math.abs(a*s+b*c)<limit) return null
          }
        }
      }
    }
    return {targets,pivot,dx,dz,lift}
  }

  destination(spot: Spot, dir: FlipDirection) {
    const roll = this.planRoll(spot,dir)
    if (roll !== undefined) return roll?.targets.get(this.columns[spot.cell][spot.level])?.cell ?? -1
    return this.singleDestination(spot,dir)
  }

  private singleDestination({ cell, level }: Spot, dir: FlipDirection) {
    const source = this.columns[cell]
    const next = neighbor(cell, dir)
    if (!source?.[level] || source[level].gap || source[level].glass || next < 0) return -1
    if (this.glassBlocksBelow && this.blocks.has(cell) && level < this.glassLevel(cell)) return -1
    if (this.columns[next][level]?.gap) return next
    const height = this.columnHeight(next)
    const climb = level === source.length - 1 && height === level + 1 && !this.exposed(next)
    return height <= level || climb ? next : -1
  }

  blockingGlass(spot: Spot, dir: FlipDirection) {
    if (this.glassBlocksBelow && this.blocks.has(spot.cell) && spot.level < this.glassLevel(spot.cell)) return spot.cell
    const next = neighbor(spot.cell, dir)
    if (next >= 0 && this.exposed(next) && spot.level === this.glassLevel(next)) return next
    return null
  }

  flip(spot: Spot, dir: FlipDirection) {
    const roll = this.planRoll(spot,dir)
    if (roll !== undefined) return roll && this.rollGroup(spot,roll)
    const next = this.singleDestination(spot, dir)
    if (next < 0) return null
    const source = this.columns[spot.cell]
    if (this.columns[next][spot.level]?.gap) return this.flipIntoGap(spot, next)
    const shattered = this.exposed(next)
    if (this.cubeSlabs) return this.flipSlab(spot, next, shattered)
    const sheet = this.blocks.has(spot.cell) ? this.glassSheet(spot.cell) : [spot.cell]
    const before = sheet.map(cell => this.columns[cell].slice())
    const [piece] = source.splice(spot.level, 1)
    this.settleSheet(sheet)
    const seeds: Piece[] = [piece]
    const drops: Piece[] = []
    const impacts: number[] = []
    sheet.forEach((cell, index) => {
      const column = this.columns[cell]
      before[index].forEach((p, level) => {
        if (p === piece || p.gap || p.glass || column.indexOf(p) >= level) return
        seeds.push(p)
        drops.push(p)
      })
      if (this.blocks.has(cell) && this.hasImpact(cell, before[index], drops)) impacts.push(cell)
    })
    const brokenCount = shattered ? this.breakImpacts([next], seeds, drops) : 0
    if (this.columns[next].length < spot.level) drops.unshift(piece)
    this.columns[next].push(piece)
    this.moves++
    this.riseCell = spot.cell
    return { piece, next, shattered, brokenCount, seeds, drops, impacts }
  }

  private rollGroup(spot: Spot, roll: Roll) {
    const before = this.columns
    const piece = before[spot.cell][spot.level]
    const gap = (): Piece => ({color:0,gap:true})
    const grid = before.map(column => column.map(p => roll.targets.has(p) ? gap() : p))
    for (const [p,{cell,level}] of roll.targets) {
      const column = grid[cell]
      if (this.blocks.has(cell) && !column.some(q => q.glass)) column.push({color:0,glass:true})
      while (column.length < level) column.push(gap())
      column[level] = p
    }
    const settled = moveSlabs(grid,this.blocks,SIZE,new Set())
    this.columns = settled.columns
    const drops = settled.moved
    const impacts = [...this.blocks].filter(i => {
      const above = this.columns[i][this.glassLevel(i)+1]
      return (above && roll.targets.has(above)) || this.hasImpact(i,before[i],drops)
    })
    this.moves++
    this.riseCell = spot.cell
    return {piece, roll, before, next:roll.targets.get(piece)!.cell, shattered:false, brokenCount:0,
      seeds:[...new Set([...roll.targets.keys(),...drops])], drops, impacts}
  }

  private flipIntoGap({cell, level}: Spot, next: number) {
    // Transfer first so the moving cube can catch an overhang as it loses support.
    const before = this.columns
    const piece = before[cell][level]
    const grid = before.map(column => column.slice())
    grid[cell][level] = {gap:true, color:0}
    grid[next][level] = piece
    const settled = moveSlabs(grid, this.blocks, SIZE, new Set(), undefined, this.cubeSlabs)
    this.columns = settled.columns
    const drops = settled.moved
    const impacts = [...this.blocks].filter(i => this.hasImpact(i, before[i], drops))
    this.moves++
    this.riseCell = cell
    return {piece, next, before, shattered:false, brokenCount:0, seeds:[...new Set([piece,...drops])], drops, impacts, cavity:true}
  }

  private flipSlab(spot: Spot, next: number, shattered: boolean) {
    const before = this.columns
    const piece = before[spot.cell][spot.level]
    const broken = shattered ? this.glassSheet(next) : []
    for (const cell of broken) this.blocks.delete(cell)
    const settled = moveSlabs(before, this.blocks, SIZE, new Set([piece]))
    this.columns = settled.columns
    const drops = settled.moved
    const impacts = [...this.blocks].filter(i => this.hasImpact(i, before[i], drops))
    const seeds = [piece, ...drops]
    if (this.columns[next].length < spot.level) drops.unshift(piece)
    this.columns[next].push(piece)
    this.moves++
    this.riseCell = spot.cell
    this.score += broken.length * 500
    return {piece, next, before, roll:undefined, shattered, brokenCount: broken.length, seeds, drops, impacts}
  }

  private hasImpact(cell: number, before: Piece[], fallen: Piece[]) {
    const column = this.columns[cell]
    const level = this.glassLevel(cell)
    const oldLevel = column[level]?.glass ? before.indexOf(column[level]) : before.length
    const support = column[level - 1]
    if (support && !support.gap && level < oldLevel && before[oldLevel - 1] !== support) return true
    const landing = column[level + 1]
    return !!landing && fallen.includes(landing) &&
      before[before.indexOf(landing) - 1] !== column[level]
  }

  // Resolve after contact, whichever side of the glass took the impact.
  breakImpacts(cells: number[], seeds: Piece[], drops: Piece[]) {
    let count = 0
    const broken = new Set(cells.flatMap(cell => this.glassSheet(cell)))
    if (this.cubeSlabs && broken.size) {
      for (const cell of broken) if (this.blocks.delete(cell)) count++
      const settled = moveSlabs(this.columns, this.blocks, SIZE, new Set())
      this.columns = settled.columns
      for (const piece of settled.moved) {
        if (!seeds.includes(piece)) seeds.push(piece)
        if (!drops.includes(piece)) drops.push(piece)
      }
      this.score += count * 500
      return count
    }
    for (const cell of broken) {
      if (!this.blocks.delete(cell)) continue
      const column = this.columns[cell]
      const level = this.glassLevel(cell)
      const riders = column.slice(level + 1)
      this.columns[cell] = column.filter(p => !p.glass && !p.gap)
      for (const piece of riders) {
        if (!seeds.includes(piece)) seeds.push(piece)
        if (!drops.includes(piece)) drops.push(piece)
      }
      count++
    }
    this.score += count * 500
    return count
  }

  private spawnColor(cell: number, level: number, refill = false): FaceId {
    const adjacent = directions.map(dir => this.columns[neighbor(cell, dir)])
    const same = new Set<FaceId>()
    const offset = new Set<FaceId>()
    for (const column of adjacent) {
      const peer = column?.[level]
      if (peer && !peer.gap && !peer.glass) same.add(peer.color)
      for (const piece of [column?.[level - 1], column?.[level + 1]]) {
        if (piece && !piece.gap && !piece.glass) offset.add(piece.color)
      }
    }
    const above = this.columns[cell][level + 1]
    const vertical = above?.glass || above?.gap ? undefined : above?.color
    // Keep the existing refill protection against repeated automatic clears.
    let choices = palette
    if (refill) {
      const distinct = palette.filter(c => c !== vertical)
      const safe = distinct.filter(c => !same.has(c))
      choices = safe.length ? safe : distinct.length ? distinct : palette
    }
    const weights = choices.map(c =>
      (same.has(c) ? 1 - SAME_LEVEL_AVOIDANCE : 1) *
      (c === vertical ? 1 - VERTICAL_AVOIDANCE : 1) *
      (offset.has(c) ? 1 - CASCADE_AVOIDANCE : 1))
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    if (!total) return choices[Math.floor(this.random() * choices.length)]
    let pick = this.random() * total
    for (let i = 0; i < choices.length; i++) {
      pick -= weights[i]
      if (pick < 0) return choices[i]
    }
    return choices[choices.length - 1]
  }

  glassSheet(origin: number) {
    const cells = new Set([origin])
    if (this.blocks.has(origin)) {
      // Snapshot the sheet before lifting so newly touching neighbors stay put.
      const level = this.glassLevel(origin)
      for (const cell of cells) {
        for (const dir of directions) {
          const next = neighbor(cell, dir)
          if (this.blocks.has(next) && this.glassLevel(next) === level) cells.add(next)
        }
      }
    }
    return [...cells]
  }

  // Empty slots below a supported sheet are real space, never matchable cubes.
  // The tallest remaining support sets the height of every part of the slab.
  private settleSheet(cells: number[]) {
    for (const cell of cells) {
      const column = this.columns[cell]
      if (column.some(p => p.gap)) this.columns[cell] = column.filter(p => !p.gap)
    }
    const height = Math.max(...cells.map(cell => this.glassLevel(cell)))
    for (const cell of cells) {
      const level = this.glassLevel(cell)
      for (let i = level; i < height; i++) {
        this.columns[cell].splice(level, 0, {color: palette[0], gap: true})
      }
    }
  }

  private lift(cells: number[]) {
    // Shift all neighbors before choosing the incoming colors.
    for (const cell of cells) this.columns[cell].unshift(...Array<Piece>(1))
    for (const cell of cells) this.columns[cell][0] = { color: this.spawnColor(cell, 0) }
  }

  // Resolve once after all falling cubes have settled. A lift isn't a landing.
  raiseColumn() {
    const cell = this.riseCell
    if (cell === null) return null
    this.riseCell = null
    if (this.cubeSlabs) {
      const before = this.columns
      const lifted = moveSlabs(before, this.blocks, SIZE, new Set(), cell)
      this.columns = lifted.columns
      const piece = { color: this.spawnColor(cell, 0) }
      this.columns[cell][0] = piece
      this.tryColumnGlass(cell)
      return { cell, color: piece.color, piece, before, seeds: [piece, ...lifted.moved] }
    }
    const column = this.columns[cell]
    const gap = column.findIndex(p => p.gap)
    const cells = gap < 0 ? this.glassSheet(cell) : [cell]
    if (gap >= 0) column.splice(gap, 1)
    this.lift(cells)
    const piece = this.columns[cell][0]
    this.tryColumnGlass(cell)
    return { cell, color: piece.color, piece, seeds: gap >= 0 ? column.slice(0, gap + 1) : cells.flatMap(i => this.columns[i]) }
  }

  get height() { return Math.max(...this.columns.map((_, cell) => this.columnHeight(cell))) }
  get atCeiling() { return this.height >= CEILING }
  get untilFloor() { return FLOOR_INTERVAL - this.moves % FLOOR_INTERVAL }

  private lastFloorMove = 0
  raiseFloor(count: number = GLASS_PER_FLOOR, chunkSize: number = GLASS_CHUNK_SIZE) {
    if (this.moves <= this.lastFloorMove || this.moves % FLOOR_INTERVAL !== 0) return null
    this.lastFloorMove = this.moves
    // A scheduled floor adds pressure without starting a match.
    this.lift(this.columns.map((_, i) => i))
    this.placeFloorGlass(count, chunkSize)
    const cell = Math.floor(AREA / 2)
    return { floor: true, cell, color: this.columns[cell][0].color, seeds: [] as Piece[] }
  }

  private glassSpawned = 0

  private tryColumnGlass(cell: number) {
    if (this.glassInterval > 0 && this.glassSpawned < Math.floor(this.moves / this.glassInterval)
        && this.insertGlass(cell)) this.glassSpawned++
  }

  private insertGlass(cell: number) {
    if (this.blocks.has(cell)) return false
    const piece = this.columns[cell][0]
    piece.glass = true
    this.blocks.add(cell)
    if (!this.stuck) return true
    this.blocks.delete(cell)
    delete piece.glass
    return false
  }

  private placeFloorGlass(count: number, chunkSize: number) {
    const free = new Set(this.columns.map((_, i) => i).filter(i => !this.blocks.has(i)))
    const frontier = new Set<number>()
    let remaining = Math.floor(count)
    let group = 0
    while (remaining > 0 && free.size) {
      if (group <= 0 || !frontier.size) {
        frontier.clear()
        group = Math.max(1, Math.floor(chunkSize))
        // Prefer a starting point with room to grow.
        const starts = [...free].filter(i => group === 1 ||
          directions.some(dir => free.has(neighbor(i, dir))))
        const pool = starts.length ? starts : [...free]
        frontier.add(pool[Math.floor(this.random() * pool.length)])
      }
      const cell = [...frontier][Math.floor(this.random() * frontier.size)]
      frontier.delete(cell)
      free.delete(cell)
      if (!this.insertGlass(cell)) continue
      remaining--
      group--
      for (const dir of directions) {
        const next = neighbor(cell, dir)
        if (free.has(next)) frontier.add(next)
      }
    }
  }

  get stuck() {
    if (this.columns.some((column, cell) => {
      const level = column.length - (column.at(-1)?.glass ? 2 : 1)
      return level >= 0 && directions.some(dir => this.destination({ cell, level }, dir) >= 0)
    })) return false
    return !this.columns.some((column, cell) => column.some((piece, level) => {
      if (piece.glass || piece.gap) return false
      const visible = (level === column.length - 1 && !this.exposed(cell)) ||
        directions.some(dir => {
          const next = neighbor(cell, dir)
          return next < 0 || (this.columns[next].length <= level && !(this.blocks.has(next) && this.glassLevel(next) === level))
        })
      return directions.some(dir => this.destination({cell,level},dir) >= 0) ||
        (visible && !!this.wave([piece], [], MIN_MATCH.tap))
    }))
  }

  matchWave(source: 'flip' | 'cascade' | 'columnPush', turn: { seeds: Piece[]; drops?: Piece[]; roll?: Roll; before?: Piece[][] }) {
    return this.wave(turn.seeds, turn.drops, MIN_MATCH[source], turn.roll, turn.before)
  }

  tap(piece: Piece) {
    const wave = this.wave([piece], [], MIN_MATCH.tap)
    if (wave) this.moves++
    return wave
  }

  // Check groups connected to moved or newly inserted cubes.
  wave(seeds: Piece[], drops: Piece[] = [], minimum = MIN_MATCH.cascade, roll?: Roll, before?: Piece[][]) {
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
          if (other && !other.gap && !other.glass && other.color === seed.color) group.add(other)
        }
      }
      if (group.size < Math.max(2, minimum)) continue
      if (roll && [...group].every(p => roll.targets.has(p))) continue
      // Vertical motion preserves every internal contact when the whole
      // group travels the same distance. New arrivals have no old slot.
      if (before) {
        const origin = spots.get(seed)!
        const oldLevel = before[origin.cell].indexOf(seed)
        const shift = origin.level - oldLevel
        if (oldLevel >= 0 && [...group].every(p => {
          const {cell,level} = spots.get(p)!
          return before[cell][level-shift] === p
        })) continue
      }
      const anchor = group.size >= Math.min(MIN_MATCH.cross, MIN_MATCH.bomb) && [...group].find(p => !p.power)
      if (anchor) created.set(anchor, group.size >= MIN_MATCH.bomb ? 'bomb' : 'cross')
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
    for (const cell of broken) for (const part of this.glassSheet(cell)) broken.add(part)
    for (const p of cleared) created.delete(p)
    return { cleared, created, broken }
  }

  collapse(wave: NonNullable<ReturnType<Drill['wave']>>, chain: number, minimum = BASE_LAYERS) {
    for (const cap of wave.broken) this.blocks.delete(cap)
    const sheets: number[][] = []
    const remaining = new Set(this.cubeSlabs ? [] : this.blocks)
    for (const cell of remaining) {
      const sheet = this.glassSheet(cell)
      sheets.push(sheet)
      for (const part of sheet) remaining.delete(part)
    }
    for (const [p, power] of wave.created) p.power = power
    const fallen: Piece[] = []
    const lifted: Piece[] = []
    const previous = this.columns
    this.columns = this.cubeSlabs ? moveSlabs(previous, this.blocks, SIZE, wave.cleared).columns
      : previous.map((column, cell) => column.filter(p =>
      p.glass ? !wave.broken.has(cell) : !p.gap && !wave.cleared.has(p)))
    for (const sheet of sheets) this.settleSheet(sheet)
    this.columns.forEach((column, cell) => {
      if (!column.length && previous[cell].length) this.clearedFloor.add(cell)
      // An exposed glass cap occupies a floor slot just like embedded glass.
      // Refilling under only the exposed end would split a joined sheet.
      const missing = minimum - this.columnHeight(cell)
      if (missing > 0) column.unshift(...Array<Piece>(missing))
    })
    for (let level = minimum - 1; level >= 0; level--) {
      this.columns.forEach((column, cell) => {
        if (level >= column.length || column[level]) return
        column[level] = { color: this.spawnColor(cell, level, true) }
        lifted.push(column[level])
      })
    }
    // A bottom refill can support a slab from one side.
    for (const sheet of sheets) this.settleSheet(sheet)
    // Only actual downward motion can trigger a landing or a powerup.
    previous.forEach((column, cell) => {
      const current = this.columns[cell]
      column.forEach((piece, i) => {
        if (piece.glass || piece.gap || wave.cleared.has(piece)) return
        const level = current.indexOf(piece)
        if (level < i) fallen.push(piece)
        if (level > i) lifted.push(piece)
      })
    })
    this.score += wave.cleared.size * 100 * chain + wave.broken.size * 500
    const impacts = [...this.blocks].filter(cell => this.hasImpact(cell, previous[cell], fallen))
    return { seeds: [...fallen, ...lifted], drops: fallen, impacts, before: this.cubeSlabs ? previous : undefined }
  }
}
