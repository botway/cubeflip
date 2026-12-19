import { DivineSoundscape } from '../audio/soundscape'
import { InputController } from '../input/InputController'
import type { FlipDirection } from '../simulation/gameState'
import { Drill, RIGID_SLAB_FLIP, MIN_MATCH, CEILING, FLOOR_INTERVAL, GLASS_INTERVAL, GLASS_PER_FLOOR, FLOOR_GOAL, col, row, type Piece } from './Drill'
import { Mine } from './Mine'
import '../arcade/style.css'
import './style.css'

const el = (id: string) => document.getElementById(id)!
el('match-rules').textContent = [
  'Tap ' + MIN_MATCH.tap + '+',
  'Flip ' + MIN_MATCH.flip + '+',
  'Cascade ' + MIN_MATCH.cascade + '+',
  'Column push ' + MIN_MATCH.columnPush + '+',
].join(' · ')
el('power-rules').textContent = 'Cross ' + MIN_MATCH.cross + '+ · Bomb ' + MIN_MATCH.bomb + '+'
el('glass-frequency').textContent = GLASS_INTERVAL > 0 || GLASS_PER_FLOOR > 0
  ? 'New glass rises from below.'
  : 'Glass appears only at the start.'
const rules = el('rules') as HTMLDialogElement
const end = el('end') as HTMLDialogElement
const audio = new DivineSoundscape()
const survival = new URLSearchParams(location.search).get('mode') !== 'stage'
const game = new Drill()
const glassLock = el('glass-lock') as HTMLInputElement
glassLock.checked = game.glassBlocksBelow
glassLock.onchange = () => { game.glassBlocksBelow = glassLock.checked }
const mine = new Mine(game, (r,c,i) => audio.playGlassBreak(r,c,i), survival)
const slabToggle = el('cube-slabs') as HTMLInputElement
const rigidToggle = el('rigid-flip') as HTMLInputElement
game.rigidFlip = RIGID_SLAB_FLIP
rigidToggle.checked = game.rigidFlip && game.cubeSlabs
rigidToggle.disabled = !game.cubeSlabs
rigidToggle.onchange = () => { game.rigidFlip = rigidToggle.checked }
slabToggle.checked = game.cubeSlabs
slabToggle.onchange = () => {
  game.setCubeSlabs(slabToggle.checked)
  rigidToggle.disabled = !game.cubeSlabs
  rigidToggle.checked = game.rigidFlip && game.cubeSlabs
  mine.reset()
  hud()
}
const { view } = mine
const key = survival ? 'cubeflip.drill.survival.best' : 'cubeflip.drill.best'
if (survival) {
  el('stage-label').textContent = 'MOVES'
  el('floor-label').textContent = 'HEIGHT'
  el('strata').hidden = false
  el('rules-title').textContent = 'Stay below the ceiling'
  el('objective').textContent = 'Each flip lifts its starting column. A floor rises every ' + FLOOR_INTERVAL + ' moves. Including glass, keep stacks below ' + CEILING + ' cubes.'
}
let best = 0
try { best = Number(localStorage.getItem(key)) || 0 } catch { /* session only */ }
let selected: Piece | null = null
let busy = false
let won = false
const format = (n: number) => n.toLocaleString('en-US')
const hint = survival ? 'Flip across, down, or up one step' : 'Swipe a cube to connect ' + MIN_MATCH.flip + ' · Blast through 6 floor tiles'
el('tip').textContent = hint
function hud(chain = 1) {
  if (game.score > best) {
    best = game.score
    try { localStorage.setItem(key, String(best)) } catch { /* session only */ }
  }
  el('stage').textContent = String(survival ? game.moves : game.stage)
  el('score').textContent = format(game.score)
  el('best').textContent = format(best)
  el('combo').textContent = '×' + chain
  if (survival) {
    el('depth').textContent = game.height + ' / ' + CEILING
    el('depth').classList.toggle('danger', game.height >= CEILING - 1)
    el('strata').innerHTML = Array.from({length:CEILING},(_,i) => i < game.height ? '<i class="dug"></i>' : '<i></i>').join('')
    el('tip').textContent = game.untilFloor === 1 ? 'New floor next move!' : 'New floor in ' + game.untilFloor + ' moves'
    return
  }
  el('depth').textContent = game.floorHits + ' / ' + FLOOR_GOAL
  el('strata').innerHTML = Array.from({length:FLOOR_GOAL},(_,i) => i < game.floorHits ? '<i class="dug"></i>' : '<i></i>').join('')
}

function gain(text: string) {
  const node = el('gain')
  node.textContent = text
  node.getAnimations().forEach(a => a.cancel())
  node.animate([{opacity:1},{opacity:1,offset:.55},{opacity:0}],{duration:1200,fill:'forwards'})
}

const comboPop = el('combo-pop').querySelector('b')!
function showCombo(chain: number) {
  comboPop.getAnimations().forEach(animation => animation.cancel())
  comboPop.textContent = 'COMBO ×' + chain
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  comboPop.animate([
    { opacity: 1, transform: reduced ? 'none' : 'scale(.8)' },
    { opacity: 1, transform: reduced ? 'none' : 'scale(1.13)', offset: .1 },
    { opacity: 1, transform: 'none', offset: .22 },
    { opacity: 1, transform: 'none', offset: .8 },
    { opacity: 0, transform: reduced ? 'none' : 'translateY(-12px)' },
  ], { duration: 1550, easing: 'ease-out' })
}

async function resolveImpacts(result: { impacts: number[]; seeds: Piece[]; drops: Piece[] }) {
  const count = game.breakImpacts(result.impacts, result.seeds, result.drops)
  if (count) {
    gain('Glass +' + format(count * 500))
    await mine.settle()
  }
}

async function play(piece: Piece, dir: FlipDirection) {
  const source = game.positions().get(piece)
  if (!source) return
  const turn = game.flip(source,dir)
  if (!turn) {
    busy = true
    const glass = game.blockingGlass(source, dir)
    gain(glass === null ? 'Blocked' : 'Glass')
    await mine.blocked(piece, glass)
    busy = false
    if (!survival) el('tip').textContent = glass !== null ? 'Shatter the glass to clear the way' : 'Flip across, down, or up one step'
    return
  }
  busy = true
  const r = row(turn.next), c = col(turn.next)
  audio.playMove({row: row(source.cell),column: col(source.cell)}, {row:r,column:c},piece.color)
  el('tip').textContent = hint
  if ('roll' in turn && turn.roll) await mine.roll(turn.roll)
  else await mine.settle(piece, turn.shattered, false, 'cavity' in turn)
  if (turn.shattered) gain('Glass +' + format(turn.brokenCount * 500))
  await resolveImpacts(turn)
  await resolveTurn(game.matchWave('flip', turn))
}

async function tap(piece: Piece) {
  busy = true
  const wave = game.tap(piece)
  if (!wave) {
    await mine.blocked(piece, null)
    busy = false
    return
  }
  const spot = game.positions().get(piece)!
  audio.playTapMatch(row(spot.cell), col(spot.cell), wave.cleared.size + wave.created.size,
    [...wave.cleared].some(p => p.power))
  await resolveTurn(wave, true)
}

async function resolveTurn(wave: ReturnType<Drill['wave']>, tapped = false) {
  let chain = 0
  while (true) {
    if (!wave) {
      // The pending rise is consumed once, even if it starts another cascade.
      const rise = game.raiseColumn() ?? (survival ? game.raiseFloor() : null)
      if (!rise) break
      if ('floor' in rise) el('tip').textContent = 'New floor rising!'
      audio.playRise(row(rise.cell), col(rise.cell), rise.color)
      await mine.settle(undefined, false, true)
      if ('floor' in rise) break
      wave = game.matchWave('columnPush', rise)
      if (!wave) continue
    }
    chain++
    if (chain > 1) showCombo(chain)
    const first = wave.cleared.values().next().value!
    const spot = game.positions().get(first)!
    const colors = [...wave.cleared].slice(0,6).map(p => p.color)
    if ([...wave.cleared].some(p => p.power)) audio.playBlitzImpact(row(spot.cell),col(spot.cell),first.color,true)
    else if (!tapped || chain > 1) audio.playStackArpeggio(row(spot.cell),col(spot.cell),0,colors.length,colors,'down')
    await mine.blast(wave.cleared, wave.created)
    const previous = game.score
    const settled = game.collapse(wave,chain, survival ? 1 : undefined)
    if (wave.created.size) el('tip').textContent = 'Drop a power cube, land on it, or match it'
    gain('+' + format(game.score-previous))
    hud(chain)
    await mine.settle()
    await resolveImpacts(settled)
    wave = game.matchWave('cascade', settled)
  }
  hud(chain || 1)
  busy = false
  if (survival) {
    if (!game.atCeiling && !game.stuck) return
    el('reason').textContent = game.atCeiling ? 'CEILING REACHED' : 'NO MOVES LEFT'
    el('result').textContent = 'Game over'
    el('final').textContent = format(game.score)
    el('summary').textContent = game.moves + ' moves'
    el('again').textContent = 'Play again'
    end.showModal()
    return
  }
  won = game.floorHits >= FLOOR_GOAL
  if (won || game.stuck) {
    el('reason').textContent = 'STAGE ' + game.stage
    el('result').textContent = won ? 'Breakthrough!' : 'No moves left'
    el('final').textContent = format(game.score)
    el('summary').textContent = game.moves + ' moves · ' + game.floorHits + ' floor tiles cleared'
    el('again').textContent = won ? 'Dig deeper' : 'Play again'
    end.showModal()
  }
}

const blocked = () => busy || rules.open || end.open || view.isInputBlocked
new InputController(view.element, {
  onUnlockAudio: () => void audio.unlock(),
  isInputBlocked: blocked,
  onTap: () => { if (selected) void tap(selected) },
  pickCube(event) {
    selected = mine.pick(event)
    return selected ? 0 : null
  },
  directionForSwipe: (dx,dy) => view.directionForSwipe(dx,dy),
  getTargetZoom: () => view.targetZoom,
  onAction(action) {
    if (action.type === 'zoom') view.setZoom(action.zoom)
    if (blocked()) return
    if (action.type === 'rotate-camera') view.rotateCamera(action.step)
    if (action.type === 'move' && selected) void play(selected,action.direction)
  },
})
function restart(advance: boolean) {
  if (!advance) game.stage = game.score = 0
  game.reset()
  mine.reset()
  selected = null
  el('tip').textContent = hint
  el('gain').textContent = ''
  comboPop.getAnimations().forEach(animation => animation.cancel())
  comboPop.textContent = ''
  hud()
}
el('help').onclick = () => { if (!busy) rules.showModal() }
el('restart').onclick = () => restart(false)
end.oncancel = e => e.preventDefault()
el('again').onclick = () => { end.close(); restart(won) }
hud()
