import { Terrain } from './Terrain'
import { exposedColorOf } from '../simulation/gameState'
import { BLAST_DURATION, IMPACT, blastTargets, createBlast } from './Blast'
import { DivineSoundscape } from '../audio/soundscape'
import { GameController } from '../game/GameController'
import { InputController } from '../input/InputController'
import { GameView } from '../render/GameView'
import { CUBE_SIZE, FACE_STYLES } from '../render/theme'
import { Glass, GLASS_BONUS } from './Glass'
import { createGlassView } from './GlassView'
import { Overflow, SIZE } from './Overflow'
import { createScoreEffects } from './ScoreEffects'
import './style.css'

const el = (id: string) => document.getElementById(id)!
const mode = document.body.dataset.mode
const terrain = mode === 'terrain'
const glass = terrain ? new Terrain() : mode === 'arcade' ? null : new Glass()
const game = glass ?? new Overflow()
const view = new GameView(el('game'))
view.board.fixedSize = SIZE
if (glass) view.setToppleSurface(landing => {
  if (!glass.blocks.has(landing.row * SIZE + landing.column)) return
  const level = glass.glassLevel(landing.row * SIZE + landing.column)
  return { height: CUBE_SIZE, breakSurface: () => {
    if (landing.targetLevel === level) glass.breakGlass(landing)
  } }
})
const audio = new DivineSoundscape()
const controller = new GameController(game, view, audio)
const rules = el('rules') as HTMLDialogElement
const end = el('end') as HTMLDialogElement
const key = terrain ? 'cubeflip.terrain.best' : glass ? 'cubeflip.glass.best' : 'cubeflip.overflow.v1.best'
let best = 0
try { best = Number(localStorage.getItem(key)) || 0 } catch { /* session only */ }
let busy = false
const effects = createScoreEffects(view, () => game.matchCombo)
const obstacles = glass && createGlassView(view.board, glass, (row, column, index) => {
  const pos = view.board.positionFor(row, column)
  pos.y += (index % 2) * .75
  effects.glass(pos, GLASS_BONUS)
  audio.playGlassBreak(row, column, index)
})
const blastPool = [createBlast(view.board.group)]
let activeBlast: ((now: number) => void) | null = null
const format = (n: number) => n.toLocaleString('en-US')

function hud() {
  if (game.score > best) {
    best = game.score
    try { localStorage.setItem(key, String(best)) } catch { /* session only */ }
  }
  const score = el('score')
  if (score.textContent !== format(game.score)) {
    score.textContent = format(game.score)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      score.animate([{ color: '#60f2d5', transform: 'scale(1.12)' }, { color: '#f5faff', transform: 'scale(1)' }], 350)
    }
  }
  el('best').textContent = format(best)
  const remaining = game instanceof Terrain ? game.movable : game.empty
  el('free').textContent = String(remaining)
  el('free').style.color = remaining <= (terrain ? 3 : 5) ? '#ff807d' : ''
  if (!terrain) el('meter').style.setProperty('--fill', remaining / (SIZE * SIZE) * 100 + '%')
  el('combo').textContent = '×' + Math.max(1, game.combo)
  el('next').innerHTML = game.next.map(id =>
    `<svg viewBox="0 0 40 44" fill="${FACE_STYLES[id].color}"><title>${FACE_STYLES[id].name}</title><path d="M20 1 39 11 20 21 1 11Z"/><path opacity=".8" d="M1 14 18.5 24V43L1 33Z"/><path opacity=".6" d="M39 14 21.5 24V43L39 33Z"/></svg>`
  ).join('')
  if (glass) {
    if (!busy) el('tip').textContent = game.moves < 3 ? 'Swipe any cube · Everything above it tips too' : glass.tip
    return
  }
  el('tip').textContent = game.moves < 2 ? 'Swipe any cube · Everything above it tips too'
    : game.empty <= 5 ? 'Make space before the board fills'
    : game.moves < 6 ? 'Swipe a stack to topple it for double points'
    : 'Stack 8 of one color to detonate'
}

function gain(message: string) {
  const node = el('gain')
  node.textContent = message
  node.getAnimations().forEach(a => a.cancel())
  node.animate([{ opacity: 1 }, { opacity: 1, offset: .65 }, { opacity: 0 }], { duration: 1500, fill: 'forwards' })
}

function blast(result: NonNullable<ReturnType<Overflow['detonate']>>) {
  controller.removeCleared(result.centers.map(c => c.id))
  const targets = blastTargets(result.centers, result.ids.map(id => game.cubes[id]))
  const bursts = result.centers.map((c, i) => {
    const burst = blastPool[i] ??= createBlast(view.board.group)
    burst.begin(view.board.positionFor(c.row, c.column), c, targets[i])
    return burst
  })
  const origin = result.centers[0]!
  let exploded = false
  const start = performance.now()
  function frame(now: number) {
    const seconds = Math.min(BLAST_DURATION, (now - start) / 1000)
    if (!exploded && seconds >= IMPACT) {
      exploded = true
      audio.playBlitzImpact(origin.row, origin.column, exposedColorOf(origin), true)
      controller.removeCleared(result.ids)
      gain('Blast +' + format(result.bonus))
      hud()
    }
    bursts.forEach(b => b.update(seconds))
    if (exploded) obstacles?.update()
    if (seconds < BLAST_DURATION) return
    for (const burst of bursts) burst.root.visible = false
    activeBlast = null
  }
  activeBlast = frame
  frame(start)
}

const input = new InputController(view.element, {
  onAction(action) {
    if (busy || game.gameOver || rules.open) return
    const moves = game.moves
    controller.handle(action)
    if (action.type !== 'move') return
    busy = moves !== game.moves
    if (!busy) gain('Blocked')
  },
  onUnlockAudio: () => { void audio.unlock() },
  isInputBlocked: () => busy || game.gameOver || controller.isInputBlocked,
  pickCube: e => view.pickCube(e, level => { game.level = level }),
  directionForSwipe: (dx, dy) => view.directionForSwipe(dx, dy),
  getTargetZoom: () => view.targetZoom,
})

el('help').onclick = () => rules.showModal()
function showRulesOnFirstVisit() {
  const seenKey = terrain ? 'cubeflip.terrain.help' : glass ? 'cubeflip.glass.has-seen-help' : 'cubeflip.blitz.has-seen-help'
  try {
    if (localStorage.getItem(seenKey)) return
    localStorage.setItem(seenKey, 'true')
  } catch {
    // Show the rules even if this browser cannot remember the visit.
  }
  rules.showModal()
}
end.oncancel = e => e.preventDefault()
function newGame() {
  busy = false
  controller.reset()
  obstacles?.reset()
  gain('')
  hud()
}
el('again').onclick = () => { end.close(); newGame() }
if (terrain) {
  el('help').onclick = () => {
    el('reroll').hidden = busy || controller.isInputBlocked
    rules.showModal()
  }
  el('reroll').onclick = newGame
}
controller.initialize()
view.prepareEffect(blastPool[0].root)
hud()
showRulesOnFirstVisit()
view.start(() => {
  // Keep the glass visible during the charge, until the blast reaches impact.
  if (!activeBlast) obstacles?.update()
  else activeBlast(performance.now())
  effects.update()
  if (activeBlast) return
  if (!busy || !view.canRevealSpawn) return
  const result = game.detonate()
  if (result) return blast(result)
  if (!game.spawning || game.empty === SIZE * SIZE) {
    const id = game.spawn()
    if (id !== null) {
      controller.revealSpawn(id)
      hud()
      return
    }
  }
  game.finishTurn()
  obstacles?.update()
  busy = false
  hud()

  if (game.gameOver) {
    if (glass) el('reason').textContent = terrain || game.empty ? 'NO MOVES LEFT' : 'NO FREE TILES'
    el('final').textContent = format(game.score)
    el('summary').textContent = game.moves + ' moves · Best ' + format(best)
    end.showModal()
  }
})
window.addEventListener('beforeunload', () => {
  obstacles?.dispose()
  input.dispose()
  for (const burst of blastPool) burst.dispose()
  view.dispose()
  audio.dispose()
})
