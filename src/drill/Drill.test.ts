import { expect, test } from 'vitest'
import type { FaceId } from '../simulation/gameState'
import { AREA, BASE_LAYERS, CEILING, FLOOR_INTERVAL, GLASS_INTERVAL, Drill, SIZE, palette } from './Drill'

function board(...cols: FaceId[][]) {
  const game = new Drill(() => 0)
  game.blocks.clear()
  game.columns = Array.from({length: AREA}, (_, i) => (cols[i] ?? []).map(color => ({color})))
  return game
}

test('terrain guarantees a legal opening blast', () => {
  let seed = 41
  for (let i=0; i<30; i++) {
    const game = new Drill(() => (seed = seed*16807%2147483647)/2147483647)
    expect(game.positions().size).toBe(AREA * BASE_LAYERS + Math.round(AREA / 2) + Math.round(AREA / 6))
    expect(game.blocks.size).toBe(4)
    const buried = [...game.blocks].filter(i => !game.exposed(i))
    expect(buried.map(i => game.glassLevel(i)).sort()).toEqual([0,1])
    expect(game.floorHits).toBe(0)
    expect(game.stuck).toBe(false)
    for (const column of game.columns) {
      column.forEach((p,j) => {
        expect(p.color).toBeLessThan(palette.length)
        expect(p.color).not.toBe(column[j-1]?.color)
      })
    }
    const opening = [1,SIZE].some(step => game.columns.some((column,cell) => {
      if (column.length !== BASE_LAYERS + 1 || game.blocks.has(cell)) return false
      const dir = step === 1 ? 'east' : 'south'
      if (game.destination({cell,level:BASE_LAYERS},dir) < 0) return false
      return [2,3].every(n => game.columns[cell+n*step]?.[BASE_LAYERS]?.color === column[BASE_LAYERS].color)
    }))
    expect(opening).toBe(true)
  }
})

test('a pair stays, diagonals do not count, and a blocked flip costs nothing', () => {
  const game = board([0],[0,2])
  game.columns[SIZE + 1].push({color:1},{color:0})
  expect(game.wave([game.columns[0][0]])).toBeNull()
  expect(game.flip({cell:0,level:0},'east')).toBeNull()
  expect(game.flip({cell:0,level:0},'west')).toBeNull()
  expect(game.moves).toBe(0)
})

test('a face-connected triple clears and falling cubes make a second blast', () => {
  const game = board([1,3,0,2],[3,1,0,2],[1,3,0,2])
  const first = game.wave([game.columns[0][2]])!
  expect(first.created.size).toBe(0)
  const falling = game.collapse(first,1)
  expect(falling.drops).toHaveLength(3)
  game.collapse(game.wave(falling.seeds,falling.drops)!,2)
  expect(game.score).toBe(900)
  expect(game.positions().size).toBe(AREA * BASE_LAYERS + 3 * Math.max(0, 2 - BASE_LAYERS))
  expect(game.floorHits).toBe(0)
  game.reset()
  expect(game.stage).toBe(2)
  expect(game.score).toBe(900)
  expect(game.floorHits).toBe(0)
})

test('a full column blast restores all base layers without seeding a cascade', () => {
  const game = board([0,0,0])
  const blast = game.wave([game.columns[0][0]])!
  expect(game.collapse(blast,1).drops).toEqual([])
  for (const column of game.columns) {
    expect(column).toHaveLength(BASE_LAYERS)
    column.forEach((piece, i) => {
      expect(piece.color).toBeLessThan(palette.length)
      expect(piece.color).not.toBe(column[i-1]?.color)
    })
  }
})

test('four creates a cross and five creates a bomb', () => {
  for (const count of [4,5]) {
    const game = board(...Array.from({length:count}, (): FaceId[] => [0]))
    const anchor = game.columns[0][0]
    game.collapse(game.wave([anchor])!,1)
    expect(anchor.power).toBe(count === 4 ? 'cross' : 'bomb')
    expect(game.positions().size).toBe(AREA * BASE_LAYERS)
    expect(game.columns[0][BASE_LAYERS - 1]).toBe(anchor)
  }
})

test('a cross triggers another charge and clears glass once', () => {
  const game = board([0],[1,2],[3],[4])
  game.blocks.add(3)
  const first = game.columns[0][0]
  first.power = 'cross'
  game.columns[2][0].power = 'bomb'
  const wave = game.wave([first],[first])!
  expect(wave.cleared.size).toBe(5)
  game.collapse(wave,1)
  expect(game.blocks.size).toBe(0)
  expect(game.score).toBe(1000)
})

test('glass locks its column and only breaks from above or a blast', () => {
  const game = board([0,1,2],[3])
  game.blocks.add(1)
  expect(game.flip({cell:1,level:0},'south')).toBeNull()
  expect(game.flip({cell:0,level:1},'east')).toBeNull()
  expect(game.flip({cell:0,level:2},'east')?.shattered).toBe(true)
  expect(game.blocks.size).toBe(0)
})

test('only an exposed cube can climb one step and glass blocks the climb', () => {
  const game = board([0,1],[2,3],[1])
  expect(game.flip({cell:1,level:0},'east')).toBeNull()
  game.blocks.add(2)
  expect(game.flip({cell:1,level:1},'east')).toBeNull()
  expect(game.moves).toBe(0)
  const turn = game.flip({cell:0,level:1},'east')!
  expect(turn.drops).toEqual([])
  expect(game.columns[1][2]).toBe(turn.piece)
  expect(game.raiseColumn()?.cell).toBe(0)
})

test('landing above a charge fires it without a color match', () => {
  for (const power of ['cross','bomb'] as const) {
    const game = board([0,1,2],[3])
    const charge = game.columns[1][0]
    charge.power = power
    const turn = game.flip({cell:0,level:2},'east')!
    expect(game.wave(turn.seeds,turn.drops)?.cleared.has(charge)).toBe(true)
  }
})

test('a cascade landing triggers a stationary powerup', () => {
  const game = board([3,0,1,2],[2,3,1],[0,2,1])
  const charge = game.columns[0][1]
  charge.power = 'bomb'
  const first = game.wave([game.columns[2][2]])!
  expect(first.cleared.has(charge)).toBe(false)
  const falling = game.collapse(first,1)
  expect(game.wave(falling.seeds,falling.drops)?.cleared.has(charge)).toBe(true)
})

test('floor refills immediately and each location counts only once per stage', () => {
  const game = new Drill(() => .3)
  for (let i=0; i<2; i++) {
    const cleared = new Set(game.columns.slice(0,3).flat())
    const fallen = game.collapse({ cleared, created:new Map(), broken:new Set() },1)
    expect(game.columns.every(c => c.length >= BASE_LAYERS)).toBe(true)
    expect(fallen.drops).toHaveLength(0)
    expect(game.floorHits).toBe(3)
  }
})

test('each successful turn raises the source column from below exactly once', () => {
  const game = new Drill(() => 0)
  game.blocks.clear()
  game.blocks.add(0)
  const before = game.positions().size
  expect(game.flip({cell:0,level:0}, 'east')).toBeNull()
  expect(game.raiseColumn()).toBeNull()
  const source = game.columns.findIndex((column, i) => i>2 && game.destination({cell:i,level:column.length-1},'south') >= 0)
  const base = game.columns[source]
  base[0].power = 'cross'
  const original = base.slice(0,-1)
  expect(game.flip({cell:source,level:game.columns[source].length-1},'south')).not.toBeNull()
  expect(game.raiseColumn()?.cell).toBe(source)
  expect(base.slice(1)).toEqual(original)
  expect(base[1].power).toBe('cross')
  expect(game.raiseColumn()).toBeNull()
  expect(game.positions().size).toBe(before+1)
  expect(game.floorHits).toBe(0)
})

for (const power of ['cross','bomb'] as const) {
  test(power + ' stays armed on a level flip and fires on a downward flip', () => {
    const game = board([0,1,2],[3,4],[0])
    const charge = game.columns[0][2]
    charge.power = power
    const roll = game.flip({cell:0,level:2},'east')!
    expect(game.wave(roll.seeds,roll.drops)).toBeNull()
    const drop = game.flip({cell:1,level:2},'east')!
    expect(game.wave(drop.seeds,drop.drops)?.cleared.has(charge)).toBe(true)
  })

  test(power + ' activates when its color matches on a level flip', () => {
    const game = board([1,2],[0],[1,2],[3,2],[4,0])
    const charge = game.columns[0][1]
    charge.power = power
    const turn = game.flip({cell:0,level:1},'east')!
    expect(turn.drops).toHaveLength(0)
    expect(game.wave(turn.seeds,turn.drops)?.cleared.has(charge)).toBe(true)
  })

  test(power + ' falls and fires when a blast removes its support', () => {
    const game = board([3,0,1,2],[2,3,1],[0,2,1])
    const charge = game.columns[0][3]
    charge.power = power
    const blast = game.wave([game.columns[2][2]])!
    const falling = game.collapse(blast,1)
    expect(falling.drops).toEqual([charge])
    expect(game.wave(falling.seeds,falling.drops)?.cleared.has(charge)).toBe(true)
  })
}

test('rolling level across the top of a powerup does not strike it', () => {
  const game = board([0,1],[2])
  game.columns[1][0].power = 'bomb'
  const turn = game.flip({cell:0,level:1},'east')!
  expect(game.wave(turn.seeds,turn.drops)).toBeNull()
})

test('a flat floor allows uphill flips and a climb can complete a match', () => {
  const game = board([0,1,2],[1,0,2],[0,1,2])
  expect(game.stuck).toBe(false)
  const turn = game.flip({cell:0,level:2},'east')!
  expect(game.wave(turn.seeds,turn.drops)?.cleared.size).toBe(3)
  game.raiseColumn()
  expect(game.columns[0]).toHaveLength(3)
})

test('each exposed top on a flat board can climb in every in-bounds direction', () => {
  const game = board(...Array.from({length:AREA}, (): FaceId[] => [0,1]))
  for (let cell = 0; cell < AREA; cell++) {
    const spot = {cell, level:1}
    expect(game.destination(spot,'east')).toBe(cell % SIZE === SIZE-1 ? -1 : cell+1)
    expect(game.destination(spot,'west')).toBe(cell % SIZE === 0 ? -1 : cell-1)
    expect(game.destination(spot,'north')).toBe(cell < SIZE ? -1 : cell-SIZE)
    expect(game.destination(spot,'south')).toBe(cell >= AREA-SIZE ? -1 : cell+SIZE)
  }
})

test('the new bottom cube can complete a match or create a power without another rise', () => {
  for (const count of [2,3,4,5]) {
    const game = board([1,2,3], ...Array.from({length:count-1}, (): FaceId[] => [0,2]))
    const turn = game.flip({cell:0,level:2}, 'east')!
    expect(game.wave(turn.seeds,turn.drops)).toBeNull()
    const rise = game.raiseColumn()!
    expect(game.columns[0][0]).toBe(rise.piece)
    const wave = game.wave(rise.seeds)
    if (count === 2) expect(wave).toBeNull()
    else {
      expect(wave!.cleared.size).toBe(count === 3 ? 3 : count-1)
      expect(wave!.created.get(rise.piece)).toBe(count === 3 ? undefined : count === 4 ? 'cross' : 'bomb')
      game.collapse(wave!,1)
    }
    expect(game.raiseColumn()).toBeNull()
  }
})

test('lifting a cube into the corner of an L completes a match above the new cube', () => {
  const game = board([4,1],[2,4])
  game.columns[SIZE].push({color:3},{color:4})
  const turn = game.flip({cell:0,level:1},'east')!
  expect(game.wave(turn.seeds,turn.drops)).toBeNull()
  const rise = game.raiseColumn()!
  const wave = game.wave(rise.seeds)!
  expect(wave.cleared).toEqual(new Set([0,1,SIZE].map(cell => game.columns[cell][1])))
  expect(wave.cleared.has(rise.piece)).toBe(false)
})

test('a refill can lift a match without detonating an unrelated lifted charge', () => {
  const game = board([4,1],[2,4],[3,4],[2,1])
  game.columns[3][0].power = 'bomb'
  const cleared = new Set([game.columns[0][1],game.columns[3][1]])
  const settled = game.collapse({cleared,created:new Map(),broken:new Set()},1,2)
  expect(settled.drops).toEqual([])
  expect(game.wave(settled.seeds,settled.drops)?.cleared.size).toBe(3)
})

test('a full floor rises once per configured interval of successful flips, including after restart', () => {
  const game = new Drill(() => 0)
  for (let run = 0; run < 2; run++) {
    game.reset()
    game.blocks.clear()
    expect(game.untilFloor).toBe(FLOOR_INTERVAL)
    for (let move = 1; move <= 2 * FLOOR_INTERVAL; move++) {
      const cell = move % 2
      const spot = {cell,level:game.columns[cell].length-1}
      expect(game.flip(spot,'north')).toBeNull()
      expect(game.raiseFloor()).toBeNull()
      const next = 1-cell
      const from = game.columns[cell].length >= game.columns[next].length ? cell : next
      expect(game.flip({cell:from,level:game.columns[from].length-1},from ? 'west' : 'east')).toBeTruthy()
      game.raiseColumn()
      const before = game.columns.map(c => c.slice())
      const floor = game.raiseFloor()
      if (move % FLOOR_INTERVAL === 0) {
        expect(floor?.seeds).toEqual([])
        game.columns.forEach((column,i) => expect(column.slice(1)).toEqual(before[i]))
      } else expect(floor).toBeNull()
      expect(game.raiseFloor()).toBeNull()
      expect(game.untilFloor).toBe(FLOOR_INTERVAL - move % FLOOR_INTERVAL)
    }
  }
})

test('a scheduled floor with matching colors reaches the ceiling without auto-clearing', () => {
  const game = board([0,1,2,3,1,2],[0],[0])
  expect(game.height).toBe(CEILING - 1)
  expect(game.atCeiling).toBe(false)
  game.moves = FLOOR_INTERVAL
  const floor = game.raiseFloor()!
  expect(game.atCeiling).toBe(true)
  expect(game.wave(floor.seeds)).toBeNull()
  expect(game.wave([game.columns[0][0]])).not.toBeNull()
  expect(game.score).toBe(0)
})

test('glass survives ordinary matches beside it and beneath it', () => {
  const game = board([1,0],[2,0],[3,0],[1])
  game.blocks.add(0)
  game.blocks.add(3)
  const wave = game.wave([game.columns[1][1]])!
  expect(wave.broken.size).toBe(0)
  game.collapse(wave,1,1)
  expect(game.glassLevel(0)).toBe(1)
  expect(game.blocks.size).toBe(2)
  expect(game.score).toBe(300)
})

test('cross reaches glass along its level and misses glass above its beam', () => {
  const game = board([1,0],[2,3],[3],[1])
  game.blocks.add(1)
  game.blocks.add(3)
  const power = game.columns[0][1]
  power.power = 'cross'
  expect(game.wave([power],[power])!.broken).toEqual(new Set([3]))
})

test('glass follows the configured spawn interval', () => {
  const game = new Drill(() => 0)
  for (let move = 1; move <= 2 * (GLASS_INTERVAL || 4); move++) {
    game.moves = move
    game.addGlass()
    expect(game.blocks.size).toBe(4 + (GLASS_INTERVAL > 0 ? Math.floor(move / GLASS_INTERVAL) : 0))
    expect(game.stuck).toBe(false)
  }
})

test('glass separates matching colors and stays intact until exposed and struck', () => {
  const game = board([0,0,0],[1,2],[3,2,1])
  game.columns[0][1].glass = true
  game.blocks.add(0)
  expect(game.wave(game.columns[0])).toBeNull()
  expect(game.flip({cell:0,level:1},'east')).toBeNull()
  expect(game.flip({cell:0,level:2},'east')).toBeTruthy()
  expect(game.exposed(0)).toBe(true)
  expect(game.flip({cell:1,level:2},'west')?.shattered).toBe(true)
  expect(game.columns[0]).toHaveLength(2)
  expect(game.blocks.size).toBe(0)
})

test('buried glass rises with the floor and breaks at the height of a cross', () => {
  const game = board([0,1],[2,3])
  game.blocks.add(0)
  game.columns[0][0].glass = true
  game.moves = FLOOR_INTERVAL
  game.raiseFloor()
  expect(game.glassLevel(0)).toBe(1)
  const power = game.columns[1][1]
  power.power = 'cross'
  const wave = game.wave([power],[power])!
  expect(wave.broken.has(0)).toBe(true)
  game.collapse(wave,1)
  expect(game.columns[0].some(p => p.glass)).toBe(false)
  expect(game.columns[0][1].color).toBe(1)
})

test('scheduled glass can enter in the bottom floor without a second surface spawn', () => {
  if (!GLASS_INTERVAL) return
  const game = new Drill(() => 0)
  game.moves = GLASS_INTERVAL
  game.addGlass(true)
  game.addGlass()
  expect(game.blocks.size).toBe(5)
  expect([...game.blocks].filter(i => game.glassLevel(i) === 0)).toHaveLength(2)
})

test('a cascade lands on glass before breaking through to a power-up', () => {
  const game = board([2,3,0,1],[1,2,0],[2,1,0])
  game.blocks.add(0)
  game.columns[0][1].glass = true
  const support = game.columns[0][0]
  support.power = 'bomb'
  const landing = game.columns[0][3]
  const settled = game.collapse(game.wave([game.columns[0][2]])!,1,1)
  expect(settled.impacts).toEqual([0])
  expect(game.blocks.has(0)).toBe(true)
  expect(game.breakImpacts(settled.impacts,settled.seeds,settled.drops)).toBe(1)
  expect(game.columns[0]).toEqual([support,landing])
  expect(game.score).toBe(800)
  expect(game.wave(settled.seeds,settled.drops)?.cleared.has(support)).toBe(true)
})

test('glass falling together with its rider stays intact', () => {
  const game = board([0,2,1],[0],[0])
  game.blocks.add(0)
  game.columns[0][1].glass = true
  const settled = game.collapse(game.wave([game.columns[0][0]])!,1,1)
  expect(settled.impacts).toEqual([])
  expect(game.glassLevel(0)).toBe(0)
})

test('blocked feedback singles out glass overhead or in the way without spending a move', () => {
  const game = board([0],[1,2],[0,2,3])
  game.blocks.add(0)
  game.blocks.add(2)
  game.columns[2][1].glass = true
  expect(game.blockingGlass({cell:0,level:0},'east')).toBe(0)
  expect(game.blockingGlass({cell:1,level:1},'west')).toBe(0)
  expect(game.blockingGlass({cell:1,level:1},'east')).toBeNull()
  expect(game.blockingGlass({cell:2,level:0},'west')).toBe(2)
  expect(game.flip({cell:1,level:1},'west')).toBeNull()
  expect(game.moves).toBe(0)
})

test('tap clears a pair in one move without a source lift or automatic pair clears', () => {
  const game = board([0,2],[1,2],[3,3])
  const pair = game.columns[0][1]
  expect(game.wave([pair])).toBeNull()
  const wave = game.tap(pair)!
  expect(wave.cleared.size).toBe(2)
  expect(game.moves).toBe(1)
  expect(game.raiseColumn()).toBeNull()
  game.collapse(wave,1,1)
  expect(game.score).toBe(200)
  expect(game.tap(game.columns[2][1])?.cleared.size).toBe(2)
})

test('diagonals, singletons and glass do not spend a tap move', () => {
  const game = board([1,1,1])
  game.columns[0][1].glass = true
  game.blocks.add(0)
  game.columns[SIZE+1].push({color:1})
  for (const piece of game.columns[0]) expect(game.tap(piece)).toBeNull()
  expect(game.moves).toBe(0)
})

test('a tap can create a power and prevent game over when no flip is available', () => {
  const game = board([1,1,1,1])
  game.blocks.add(0)
  expect(game.stuck).toBe(false)
  const anchor = game.columns[0][2]
  expect(game.tap(anchor)?.created.get(anchor)).toBe('cross')
})

test('a flip blasts a pair while column rises still require three', () => {
  const game = board([0,2],[1],[3,2])
  const turn = game.flip({cell:0,level:1},'east')!
  expect(game.wave(turn.seeds,turn.drops)).toBeNull()
  const wave = game.matchWave(turn)!
  expect(wave.cleared).toEqual(new Set([turn.piece,game.columns[2][1]]))
  expect(wave.created.size).toBe(0)
})

test('a falling pair blasts on the second wave and scores a combo', () => {
  const game = board([0,1,2],[3,1,2])
  const first = game.tap(game.columns[0][1])!
  const settled = game.collapse(first,1,1)
  const cascade = game.matchWave(settled)!
  expect(cascade.cleared.size).toBe(2)
  game.collapse(cascade,2,1)
  expect(game.score).toBe(600)
})
