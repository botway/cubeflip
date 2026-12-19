import { expect, test } from 'vitest'
import type { FaceId } from '../simulation/gameState'
import { MIN_MATCH, AREA, BASE_LAYERS, CEILING, FLOOR_INTERVAL, Drill, SIZE, palette } from './Drill'

function board(...cols: FaceId[][]) {
  const game = new Drill(() => 0, 0)
  game.blocks.clear()
  game.columns = Array.from({length: AREA}, (_, i) => (cols[i] ?? []).map(color => ({color})))
  return game
}

test('a refill keeps exposed and buried ends of a glass slab level', () => {
  const game = board([0],[0,2,1])
  game.setCubeSlabs(true)
  game.blocks.add(0)
  game.blocks.add(1)
  game.columns[1][1].glass = true
  const rider = game.columns[1][2]
  game.collapse({
    cleared: new Set([game.columns[0][0], game.columns[1][0]]),
    created: new Map(), broken: new Set(),
  }, 1, 1)
  expect([game.glassLevel(0), game.glassLevel(1)]).toEqual([0,0])
  expect(game.positions().get(rider)?.level).toBe(1)
  expect(game.flip({cell:1,level:1}, 'south')).toBeTruthy()
  expect(game.raiseColumn()?.cell).toBe(1)
  expect([game.glassLevel(0), game.glassLevel(1)]).toEqual([1,1])
  expect(game.glassSheet(0)).toEqual([0,1])
})

test('a horizontal slab rolls upright and back without matching itself', () => {
  const game = board([0],[0])
  game.rigidFlip = true
  const [a,b] = [game.columns[0][0],game.columns[1][0]]
  const turn = game.flip({cell:0,level:0},'east')!
  expect(game.columns[2]).toEqual([b,a])
  expect(game.columns[2][1]).toBe(a)
  expect(game.matchWave('flip',turn)).toBeNull()
  expect(game.flip({cell:2,level:1},'west')).toBeTruthy()
  expect(game.columns[0][0]).toBe(a)
  expect(game.columns[1][0]).toBe(b)
})

test('an L rotates south as a unit and matches a new neighbor', () => {
  const game = board([1,1],[1])
  game.rigidFlip = true
  game.columns[3*SIZE] = [{color:1}]
  const turn = game.flip({cell:1,level:0},'south')!
  expect([SIZE,SIZE+1,2*SIZE].map(i => game.columns[i][0].color)).toEqual([1,1,1])
  expect(game.matchWave('flip',turn)?.created.size).toBe(1)
})

test('a blocked swing or off-board topple leaves every piece in place', () => {
  const game = board([0,0],[1])
  game.rigidFlip = true
  game.columns[1][0] = {gap:true,color:0}
  game.blocks.add(1)
  const before = game.positions()
  expect(game.flip({cell:0,level:0},'east')).toBeNull()
  expect(game.flip({cell:0,level:1},'north')).toBeNull()
  expect(game.positions()).toEqual(before)
  expect(game.moves).toBe(0)
  game.blocks.clear()
  game.columns[1] = [{color:2},{color:2}]
  expect(game.flip({cell:0,level:0},'east')).toBeNull()
})

test('pull a bar sideways under a supported overhang and land on glass', () => {
  const game = board([2,0,3],[1])
  game.rigidFlip = true
  game.columns[SIZE] = [{color:1},{color:0},{color:3}]
  game.columns[2*SIZE] = [{color:2},{color:4},{color:3}]
  game.blocks.add(SIZE+1)
  const turn = game.flip({cell:SIZE,level:1},'east')!
  expect(turn).toMatchObject({roll:{slide:true}, impacts:[SIZE+1]})
  expect(game.columns[1][1].color).toBe(0)
  expect(game.columns[SIZE+1][1].color).toBe(0)
  expect(game.columns[0][2].color).toBe(3)
})

test('pulling a slab checks every lane and respects the glass lock', () => {
  const game = board([0,2],[1])
  game.rigidFlip = true
  game.columns[SIZE] = [{color:0}]
  const spot = {cell:0,level:0}
  expect(game.flip(spot,'east')).toBeNull()
  game.columns[1] = []
  game.blocks.add(SIZE+1)
  expect(game.flip(spot,'east')).toBeNull()
  game.blocks.clear()
  game.blocks.add(SIZE)
  game.glassBlocksBelow = true
  expect(game.flip(spot,'east')).toBeNull()
  game.glassBlocksBelow = false
  expect(game.flip(spot,'east')).toMatchObject({roll:{slide:true}})
  expect(game.columns[0][0].color).toBe(2)
})

test('blocked feedback follows the whole rigid slab around corners and up levels', () => {
  const game = board([0,0],[1,0],[0])
  game.rigidFlip = true
  const spot = {cell:0,level:0}
  expect(game.flip(spot,'west')).toBeNull()
  expect([...game.movingSlab(spot)!.keys()]).toEqual([...game.columns[0],game.columns[1][1]])
  game.rigidFlip = false
  expect(game.movingSlab(spot)?.size).toBe(1)
})

test('ceiling warnings follow a connected slab down and around a corner', () => {
  const game = board(Array<FaceId>(CEILING-3).fill(1).concat([0,0]))
  game.setCubeSlabs(true)
  game.rigidFlip = false
  game.columns[1] = Array.from({length:CEILING-2},()=>({color:2}))
  game.columns[1].at(-1)!.color = 0
  game.columns[SIZE+1] = [{color:0}]
  expect(game.ceilingWarnings()).toEqual(new Set([
    ...game.columns[0].slice(-2), game.columns[1].at(-1)!,
  ]))
  game.setCubeSlabs(false)
  expect(game.ceilingWarnings()).toEqual(new Set([game.columns[0].at(-1)!]))
})

test('a pair can climb one step and stand upright', () => {
  const game = board([0],[0],[1])
  game.rigidFlip = true
  expect(game.flip({cell:0,level:0},'east')).toBeTruthy()
  expect(game.columns[2].map(p => p.color)).toEqual([1,0,0])
})

test('a tower can climb as a bridge, but needs headroom and a solid step', () => {
  const game = board([0,0],[1])
  game.rigidFlip = true
  game.blocks.add(0)
  expect(game.flip({cell:0,level:0},'east')).toBeNull()
  game.blocks.clear()
  game.columns[1][0].glass = true
  game.blocks.add(1)
  expect(game.flip({cell:0,level:0},'east')).toBeNull()
  game.blocks.clear()
  delete game.columns[1][0].glass
  expect(game.flip({cell:0,level:0},'east')).toBeTruthy()
  expect(game.columns[1][1].color).toBe(0)
  expect(game.columns[2][1].color).toBe(0)
  expect(game.columns[2][0].gap).toBe(true)
})

test('a slab drops together after rolling off a ledge', () => {
  const game = board([2,0],[3,0])
  game.rigidFlip = true
  const turn = game.flip({cell:1,level:1},'east')!
  expect(turn.drops).toHaveLength(2)
  expect(game.columns[2].map(p => p.color)).toEqual([0,0])
})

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

test('at minimum three a pair stays, diagonals do not count, and a blocked flip costs nothing', () => {
  const game = board([0],[0,2])
  game.columns[SIZE + 1].push({color:1},{color:0})
  expect(game.wave([game.columns[0][0]], [], 3)).toBeNull()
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

test('locked glass blocks its column and breaks on a drop from above', () => {
  const game = board([0,1,2],[3])
  game.glassBlocksBelow = true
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
  const game = new Drill(() => 0, 0)
  game.cubeSlabs = false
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
    game.cubeSlabs = false
    const turn = game.flip({cell:0,level:2}, 'east')!
    expect(game.wave(turn.seeds,turn.drops)).toBeNull()
    const rise = game.raiseColumn()!
    expect(game.columns[0][0]).toBe(rise.piece)
    const wave = game.matchWave('columnPush', rise)!
    expect(wave.cleared.size).toBe(count < 4 ? count : count-1)
    expect(wave.created.get(rise.piece)).toBe(count < 4 ? undefined : count === 4 ? 'cross' : 'bomb')
    game.collapse(wave,1)
    expect(game.raiseColumn()).toBeNull()
  }
})

test('a push carries an existing slab without blasting it unless it joins another cube', () => {
  for (const join of [false,true]) {
    const game = board([4,1],[4],[2,join ? 4 : 3])
    game.setCubeSlabs(true)
    expect(game.flip({cell:0,level:1},'south')).toBeTruthy()
    const rise = game.raiseColumn()!
    expect(game.columns[1][1].color).toBe(4)
    const wave = game.matchWave('columnPush',rise)
    if (join) expect(wave?.cleared.size).toBe(3)
    else {
      expect(wave).toBeNull()
      expect(game.tap(game.columns[1][1])?.cleared.size).toBe(2)
    }
  }
})

test('a falling slab keeps its existing bonds without triggering a cascade', () => {
  const game = board([1,4],[2,4])
  game.setCubeSlabs(true)
  const turn = game.collapse({
    cleared:new Set([game.columns[0][0],game.columns[1][0]]),created:new Map(),broken:new Set(),
  },1)
  expect(turn.drops).toHaveLength(2)
  expect(game.matchWave('cascade',turn)).toBeNull()
})

test('lifting a cube into the corner of an L completes a match above the new cube', () => {
  const game = board([4,1],[2,4])
  game.columns[SIZE].push({color:3},{color:4})
  const turn = game.flip({cell:0,level:1},'east')!
  expect(game.wave(turn.seeds,turn.drops)).toBeNull()
  const rise = game.raiseColumn()!
  const wave = game.matchWave('columnPush', rise)!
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
  const game = new Drill(() => 0, 0)
  for (let run = 0; run < 2; run++) {
    game.reset()
    game.blocks.clear()
    expect(game.untilFloor).toBe(FLOOR_INTERVAL)
    for (let move = 1; move <= 2 * FLOOR_INTERVAL; move++) {
      const cell = move % 2
      const spot = {cell,level:game.columns[cell].length-1}
      expect(game.flip(spot,'north')).toBeNull()
      expect(game.raiseFloor(0)).toBeNull()
      const next = 1-cell
      const from = game.columns[cell].length >= game.columns[next].length ? cell : next
      expect(game.flip({cell:from,level:game.columns[from].length-1},from ? 'west' : 'east')).toBeTruthy()
      game.raiseColumn()
      const before = game.columns.map(c => c.slice())
      const floor = game.raiseFloor(0)
      if (move % FLOOR_INTERVAL === 0) {
        expect(floor?.seeds).toEqual([])
        game.columns.forEach((column,i) => expect(column.slice(1)).toEqual(before[i]))
      } else expect(floor).toBeNull()
      expect(game.raiseFloor(0)).toBeNull()
      expect(game.untilFloor).toBe(FLOOR_INTERVAL - move % FLOOR_INTERVAL)
    }
  }
})

test('a scheduled floor with matching colors reaches the ceiling without auto-clearing', () => {
  const game = board(Array.from({length: CEILING - 1}, (_, i): FaceId => i % 2 ? 1 : 0),[0],[0])
  expect(game.height).toBe(CEILING - 1)
  expect(game.atCeiling).toBe(false)
  game.moves = FLOOR_INTERVAL
  const floor = game.raiseFloor(0)!
  expect(game.atCeiling).toBe(true)
  expect(game.wave(floor.seeds)).toBeNull()
  expect(game.wave([game.columns[0][0]])).not.toBeNull()
  expect(game.score).toBe(0)
})

test('only glass dropping onto a new support breaks after an ordinary match', () => {
  const game = board([1,0],[2,0],[3,0],[1])
  game.blocks.add(0)
  game.blocks.add(3)
  const wave = game.wave([game.columns[1][1]])!
  expect(wave.broken.size).toBe(0)
  const settled = game.collapse(wave,1,1)
  expect(game.glassLevel(0)).toBe(1)
  expect(game.blocks.size).toBe(2)
  expect(game.score).toBe(300)
  expect(settled.impacts).toEqual([0])
  game.breakImpacts(settled.impacts, settled.seeds, settled.drops)
  expect(game.blocks).toEqual(new Set([3]))
  expect(game.score).toBe(800)
})

test('embedded glass falls through a gap and its rider continues after impact', () => {
  const game = board([1,0,0,3,2])
  game.blocks.add(0)
  game.columns[0][3].glass = true
  const rider = game.columns[0][4]
  const settled = game.collapse(game.tap(game.columns[0][1])!,1,1)
  expect(settled.impacts).toEqual([0])
  game.breakImpacts(settled.impacts, settled.seeds, settled.drops)
  expect(game.columns[0][1]).toBe(rider)
  expect(settled.drops).toEqual([rider])
  expect(game.blocks.size).toBe(0)
})

test('glass keeps its support when the gap opens further down', () => {
  const game = board([0,0,1,2])
  game.blocks.add(0)
  expect(game.collapse(game.tap(game.columns[0][0])!,1,1).impacts).toEqual([])
})

test('cross reaches glass along its level and misses glass above its beam', () => {
  const game = board([1,0],[2,3],[3],[1])
  game.blocks.add(1)
  game.blocks.add(3)
  const power = game.columns[0][1]
  power.power = 'cross'
  expect(game.wave([power],[power])!.broken).toEqual(new Set([3]))
})

test('glass replaces the incoming cube on a scheduled column push', () => {
  const game = new Drill(() => 0, 3)
  game.cubeSlabs = false
  game.blocks.clear()
  game.columns = Array.from({length: AREA}, () => [{color:1},{color:2}])
  for (let move = 1; move <= 3; move++) {
    const cell = (move-1)*SIZE
    const support = game.columns[cell][0]
    game.flip({cell,level:1},'east')
    game.raiseColumn()
    expect(game.columns[cell][1]).toBe(support)
    expect(!!game.columns[cell][0].glass).toBe(move === 3)
  }
  expect(game.blocks).toEqual(new Set([SIZE*2]))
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
  game.raiseFloor(0)
  expect(game.glassLevel(0)).toBe(1)
  const power = game.columns[1][1]
  power.power = 'cross'
  const wave = game.wave([power],[power])!
  expect(wave.broken.has(0)).toBe(true)
  game.collapse(wave,1)
  expect(game.columns[0].some(p => p.glass)).toBe(false)
  expect(game.columns[0][1].color).toBe(1)
})

test('floor glass enters through the bottom, never on the surface', () => {
  const game = new Drill(() => 0, FLOOR_INTERVAL)
  const opening = new Set(game.blocks)
  game.moves = FLOOR_INTERVAL
  game.raiseFloor(1)
  const fresh = [...game.blocks].filter(i => !opening.has(i))
  expect(fresh).toHaveLength(1)
  expect(game.columns[fresh[0]][0].glass).toBe(true)
  expect(game.glassLevel(fresh[0])).toBe(0)
  expect(game.exposed(fresh[0])).toBe(false)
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
  game.glassBlocksBelow = true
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
  expect(game.wave([pair], [], 3)).toBeNull()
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

test('a flip blasts a pair', () => {
  const game = board([0,2],[1],[3,2])
  const turn = game.flip({cell:0,level:1},'east')!
  const wave = game.matchWave('flip', turn)!
  expect(wave.cleared).toEqual(new Set([turn.piece,game.columns[2][1]]))
  expect(wave.created.size).toBe(0)
})

test('a newly formed falling pair blasts on the second wave and scores a combo', () => {
  const game = board([0,1,2],[3,1])
  game.columns[SIZE].push({color:4},{color:2})
  const first = game.tap(game.columns[0][1])!
  const settled = game.collapse(first,1,1)
  const cascade = game.matchWave('cascade', settled)!
  expect(cascade.cleared.size).toBe(2)
  game.collapse(cascade,2,1)
  expect(game.score).toBe(600)
})

test('a lifted cube can clear a pair above the new bottom cube', () => {
  const game = board([4,1],[2,4])
  const turn = game.flip({cell:0,level:1},'east')!
  expect(game.matchWave('flip', turn)).toBeNull()
  const rise = game.raiseColumn()!
  expect(game.matchWave('columnPush', rise)?.cleared).toEqual(new Set([game.columns[0][1],game.columns[1][1]]))
})

test('match settings can be tuned independently', () => {
  const saved = {...MIN_MATCH}
  try {
    Object.assign(MIN_MATCH, {tap:3, flip:2, cascade:4, columnPush:5, cross:3, bomb:4})
    const game = board([0,0],[1,1,1],[2,2,2,2])
    const pair = {seeds:[game.columns[0][0]]}
    expect(game.tap(pair.seeds[0])).toBeNull()
    expect(game.matchWave('flip', pair)?.cleared.size).toBe(2)
    const triple = game.columns[1][0]
    expect(game.tap(triple)?.created.get(triple)).toBe('cross')
    expect(game.matchWave('cascade', {seeds:[triple]})).toBeNull()
    const four = game.columns[2][0]
    expect(game.matchWave('cascade', {seeds:[four]})?.created.get(four)).toBe('bomb')
    expect(game.matchWave('columnPush', {seeds:[four]})).toBeNull()
  } finally {
    Object.assign(MIN_MATCH, saved)
  }
})

test('a surface glass cap reaches the ceiling and counts toward the warning height', () => {
  const game = board(Array<FaceId>(CEILING - 2).fill(1))
  game.blocks.add(0)
  expect(game.height).toBe(CEILING - 1)
  expect(game.atCeiling).toBe(false)
  game.columns[0].unshift({color:2})
  expect(game.atCeiling).toBe(true)
  game.blocks.delete(0)
  expect(game.atCeiling).toBe(false)
})

test('embedded glass counts exactly once even after becoming exposed', () => {
  const game = board(Array<FaceId>(CEILING).fill(1))
  game.blocks.add(0)
  game.columns[0][CEILING - 2].glass = true
  expect(game.height).toBe(CEILING)
  game.columns[0].pop()
  expect(game.height).toBe(CEILING - 1)
  expect(game.atCeiling).toBe(false)
})

test('glass lock can be switched mid-run for both surface and embedded glass', () => {
  for (const embedded of [false,true]) {
    const game = board([0,1],[2])
    game.blocks.add(0)
    if (embedded) game.columns[0].push({color:3,glass:true})
    const spot = {cell:0,level:1}
    game.glassBlocksBelow = true
    expect(game.flip(spot,'east')).toBeNull()
    expect(game.blockingGlass(spot,'east')).toBe(0)
    game.glassBlocksBelow = false
    expect(game.blockingGlass(spot,'east')).toBeNull()
    expect(game.flip({cell:0,level:2},'east')).toBeNull()
    const turn = game.flip(spot,'east')!
    expect(turn.drops).toEqual([])
    expect(game.glassLevel(0)).toBe(1)
    expect(game.blocks.has(0)).toBe(true)
    expect(turn.impacts).toEqual([0])
    expect(game.breakImpacts(turn.impacts,turn.seeds,turn.drops)).toBe(1)
    expect(game.blocks.has(0)).toBe(false)
    game.raiseColumn()
    expect(game.columnHeight(0)).toBe(2)
    expect(game.moves).toBe(1)
  }
})

test('floor glass grows as a connected group independent of column glass', () => {
  for (const random of [0, .35, .99]) {
    const game = new Drill(() => random, 0)
    game.blocks.clear()
    game.columns = Array.from({length:AREA}, () => [{color:1}])
    game.moves = FLOOR_INTERVAL
    game.raiseFloor(4,4)
    expect(game.blocks.size).toBe(4)
    const cells = [...game.blocks]
    const joined = new Set([cells[0]])
    for (const i of joined) {
      for (const j of cells) {
        if (Math.abs(i%SIZE-j%SIZE) + Math.abs(Math.floor(i/SIZE)-Math.floor(j/SIZE)) === 1) joined.add(j)
      }
    }
    expect(joined.size).toBe(4)
    expect(cells.every(i => game.glassLevel(i) === 0)).toBe(true)
  }
})

test('pushing one corner lifts the whole connected glass sheet exactly once', () => {
  const game = board([0,2],[0,3],[1,0],[4])
  game.columns[SIZE].push({color:0},{color:4})
  const sheet = [0,1,SIZE]
  for (const cell of sheet) {
    game.columns[cell][0].glass = true
    game.blocks.add(cell)
  }
  // An adjacent higher sheet and a diagonal neighbor are separate.
  game.blocks.add(2)
  game.columns[2][1].glass = true
  game.blocks.add(2*SIZE+1)
  game.columns[2*SIZE+1].push({color:1,glass:true})
  expect(game.flip({cell:0,level:1},'east')).toBeTruthy()
  const before = game.columns.map(column => column.slice())
  const rise = game.raiseColumn()!
  game.columns.forEach((column, i) => {
    if (sheet.includes(i)) {
      expect(column.slice(1)).toEqual(before[i])
      expect(game.glassLevel(i)).toBe(1)
      for (const p of column) if (!p.glass && !p.gap) expect(rise.seeds).toContain(p)
    } else expect(column).toEqual(before[i])
  })
  expect(game.moves).toBe(1)
  expect(game.raiseColumn()).toBeNull()
})

test('a slab bridges a missing support and the column push only fills the gap', () => {
  const game = board([0,1,2,3],[2,3,1,0])
  for (const cell of [0,1]) {
    game.blocks.add(cell)
    game.columns[cell][2].glass = true
  }
  game.glassBlocksBelow = false
  const rider = game.columns[0][3]
  const turn = game.flip({cell:0,level:1},'south')!
  expect(turn.impacts).toEqual([])
  expect(turn.drops).not.toContain(rider)
  expect(game.glassLevel(0)).toBe(2)
  expect(game.columns[0][1].gap).toBe(true)
  expect(game.positions().get(rider)?.level).toBe(3)
  const rise = game.raiseColumn()!
  expect(rise.seeds).not.toContain(rider)
  expect(game.glassLevel(0)).toBe(game.glassLevel(1))
  expect(game.columns[0].some(p => p.gap)).toBe(false)
})

test('the last support releases the whole slab and one impact breaks it together', () => {
  const game = board([1,0,2,3],[2,1,0,4])
  for (const cell of [0,1]) {
    game.blocks.add(cell)
    game.columns[cell][2].glass = true
  }
  const remove = (cell:number) => game.collapse({
    cleared:new Set([game.columns[cell][1]]), created:new Map(), broken:new Set()
  },1,1)
  expect(remove(0).impacts).toEqual([])
  expect(game.glassLevel(0)).toBe(2)
  const settled = remove(1)
  expect([game.glassLevel(0),game.glassLevel(1)]).toEqual([1,1])
  expect(game.breakImpacts(settled.impacts,settled.seeds,settled.drops)).toBe(2)
  expect(game.blocks.size).toBe(0)
  expect(game.columns.slice(0,2).map(c => c.length)).toEqual([2,2])
})

test('a direct hit breaks connected glass and releases riders across the sheet', () => {
  const game = board([1,2,3],[0],[1,2,3])
  game.blocks.add(1)
  game.blocks.add(2)
  game.columns[2][1].glass = true
  const rider = game.columns[2][2]
  const turn = game.flip({cell:0,level:2},'east')!
  expect(turn.brokenCount).toBe(2)
  expect(turn.drops).toContain(rider)
  expect(game.columns[2][1]).toBe(rider)
  expect(game.score).toBe(1000)
})

test('cube slabs bridge and suspend same-color cubes across all three axes', () => {
  const game = board([0,2,2],[1,3,2])
  game.columns[SIZE+1].push({color:4},{color:2},{color:2})
  game.setCubeSlabs(true)
  const hanging = game.columns[SIZE+1][1]
  const remove = (cell:number) => game.collapse({
    cleared:new Set([game.columns[cell][0]]), created:new Map(), broken:new Set()
  },1,1)
  expect(remove(SIZE+1).drops).toEqual([])
  expect(game.columns[SIZE+1][0].gap).toBe(true)
  expect(game.positions().get(hanging)?.level).toBe(1)
  remove(1)
  expect(game.positions().get(hanging)?.level).toBe(1)
  const last = remove(0)
  expect(last.drops).toContain(hanging)
  expect(game.positions().get(hanging)?.level).toBe(0)
})

test('a column push lifts a bonded overhang, its hanging member and riders', () => {
  const game = board([1,2,4],[0,2,3])
  game.columns[SIZE+1].push({color:2},{color:2})
  game.setCubeSlabs(true)
  const support = game.columns[1][0]
  const rider = game.columns[1][2]
  const hanging = game.columns[SIZE+1][0]
  game.flip({cell:0,level:2},'south')
  const rise = game.raiseColumn()!
  expect(game.positions().get(support)?.level).toBe(0)
  expect(game.positions().get(rider)?.level).toBe(3)
  expect(game.positions().get(hanging)?.level).toBe(1)
  expect(rise.seeds).toContain(rider)
  expect(rise.seeds).not.toContain(support)
  expect(game.columns[1][1].gap).toBe(true)
  game.setCubeSlabs(false)
  expect(game.positions().get(hanging)?.level).toBe(0)
  expect(game.positions().get(rider)?.level).toBe(2)
  expect(game.moves).toBe(1)
})

test('swiping detaches one cube but diagonal colors do not support it', () => {
  const game = board([1,3],[1])
  game.columns[SIZE+1].push({color:0},{color:3})
  game.setCubeSlabs(true)
  const turn = game.flip({cell:0,level:0},'south')!
  expect(turn.drops).toEqual([game.columns[0][0]])
  expect(game.columns[1]).toHaveLength(1)
  expect(game.columns[SIZE+1]).toHaveLength(2)
})

test('flip through a gap under a colored slab, land below it and roll back out', () => {
  const game = board([1,2,0],[3,1,1,4],[2,3,2,4])
  game.setCubeSlabs(true)
  game.collapse({cleared:new Set(game.columns[1].slice(1,3)),created:new Map(),broken:new Set()},1,1)
  const roof = game.columns[1][3]
  const red = game.columns[0][2]
  const turn = game.flip({cell:0,level:2},'east')!
  expect(turn.drops).toContain(red)
  expect(game.positions().get(red)).toEqual({cell:1,level:1})
  expect(game.positions().get(roof)).toEqual({cell:1,level:3})
  expect(game.flip({cell:1,level:1},'east')).toBeNull()
  expect(game.flip({cell:1,level:1},'south')?.piece).toBe(red)
  expect(game.moves).toBe(2)
})

test('rolling sideways below glass does not strike the roof', () => {
  const game = board([2,0],[1,3],[2,3])
  game.blocks.add(1)
  game.blocks.add(2)
  game.collapse({cleared:new Set([game.columns[1][1]]),created:new Map(),broken:new Set()},1,1)
  const turn = game.flip({cell:0,level:1},'east')!
  expect(turn.shattered).toBe(false)
  expect(turn.impacts).toEqual([])
  expect(turn.drops).toEqual([])
  expect(game.blocks.size).toBe(2)
  expect(game.columns[1][1]).toBe(turn.piece)
  expect(game.glassLevel(1)).toBe(2)
})
