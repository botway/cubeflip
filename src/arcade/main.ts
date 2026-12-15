import { BLAST_DURATION, IMPACT, blastTargets, createBlast } from './Blast'
import { DivineSoundscape } from '../audio/soundscape'
import { GameController } from '../game/GameController'
import { InputController } from '../input/InputController'
import { GameView } from '../render/GameView'
import { FACE_STYLES } from '../render/theme'
import { Overflow, SIZE } from './Overflow'
import { createScoreEffects } from './ScoreEffects'
import './style.css'

const el = (id: string) => document.getElementById(id)!
const game = new Overflow()
const view = new GameView(el('game'))
view.board.fixedSize = SIZE
const audio = new DivineSoundscape()
const controller = new GameController(game, view, audio)
const rules = el('rules') as HTMLDialogElement
const end = el('end') as HTMLDialogElement
const key = 'cubeflip.overflow.v1.best'
let best = 0
try { best = Number(localStorage.getItem(key)) || 0 } catch { /* session only */ }
let busy = false
const updateEffects = createScoreEffects(view, () => game.matchCombo)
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
  el('free').textContent = String(game.empty)
  el('free').style.color = game.empty <= 5 ? '#ff807d' : ''
  el('meter').style.setProperty('--fill', game.empty / (SIZE * SIZE) * 100 + '%')
  el('combo').textContent = '×' + Math.max(1, game.combo)
  el('next').innerHTML = game.next.map(id =>
    `<svg viewBox="0 0 40 44" fill="${FACE_STYLES[id].color}"><title>${FACE_STYLES[id].name}</title><path d="M20 1 39 11 20 21 1 11Z"/><path opacity=".8" d="M1 14 18.5 24V43L1 33Z"/><path opacity=".6" d="M39 14 21.5 24V43L39 33Z"/></svg>`
  ).join('')
  el('tip').textContent = game.moves < 2 ? 'Swipe a cube to roll · Match colors to stack'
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
      audio.playBlitzImpact(origin.row, origin.column, origin.faces.top)
      controller.removeCleared(result.ids)
      gain('Blast +' + format(result.bonus))
      hud()
    }
    bursts.forEach(b => b.update(seconds))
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
  pickCube: e => view.pickCube(e),
  directionForSwipe: (dx, dy) => view.directionForSwipe(dx, dy),
  getTargetZoom: () => view.targetZoom,
})

el('help').onclick = () => rules.showModal()
function showRulesOnFirstVisit() {
  const seenKey = 'cubeflip.blitz.has-seen-help'
  try {
    if (localStorage.getItem(seenKey)) return
    localStorage.setItem(seenKey, 'true')
  } catch {
    // Show the rules even if this browser cannot remember the visit.
  }
  rules.showModal()
}
end.oncancel = e => e.preventDefault()
el('again').onclick = () => {
  end.close()
  controller.reset()
  gain('')
  hud()
}
controller.initialize()
view.prepareEffect(blastPool[0].root)
hud()
showRulesOnFirstVisit()
view.start(() => {
  updateEffects()
  if (activeBlast) return activeBlast(performance.now())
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
  busy = false
  hud()

  if (game.gameOver) {
    el('final').textContent = format(game.score)
    el('summary').textContent = game.moves + ' moves · Best ' + format(best)
    end.showModal()
  }
})
window.addEventListener('beforeunload', () => {
  input.dispose()
  for (const burst of blastPool) burst.dispose()
  view.dispose()
  audio.dispose()
})
