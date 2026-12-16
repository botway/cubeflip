import { bindOutput } from './audio/output'
import { DivineSoundscape } from './audio/soundscape'
import { GameController } from './game/GameController'
import { InputController } from './input/InputController'
import { GameView } from './render/GameView'
import { CubeFlipGame } from './simulation/gameState'
import { Hud } from './ui/Hud'
import './styles.css'

const gameElement = requireElement<HTMLDivElement>('#game')
const loader = requireElement<HTMLDivElement>('#loader')
const gameShell = requireElement<HTMLElement>('.game-shell')
const simulation = new CubeFlipGame()
const soundscape = new DivineSoundscape()
bindOutput(soundscape)
const hud = new Hud()
const view = new GameView(gameElement)
const controller = new GameController(simulation, view, soundscape, hud)

hud.setSoundCharacterHandler((position, settled) => {
  soundscape.setSoundCharacter(position.x, position.y, settled)
})

const input = new InputController(view.element, {
  onAction: (action) => controller.handle(action),
  onUnlockAudio: () => { void soundscape.unlock() },
  isInputBlocked: () => controller.isInputBlocked,
  pickCube: (event) => view.pickCube(event, level => { simulation.level = level }),
  directionForSwipe: (dx, dy) => view.directionForSwipe(dx, dy),
  getTargetZoom: () => view.targetZoom,
})

controller.initialize()
let hasRenderedFirstFrame = false
view.start(() => {
  controller.update()
  if (hasRenderedFirstFrame) return
  hasRenderedFirstFrame = true
  window.setTimeout(() => {
    gameShell.classList.add('game-shell--ready')
    loader.classList.add('loader--hidden')
    loader.addEventListener('transitionend', () => loader.remove(), { once: true })
  }, 650)
})

window.addEventListener('beforeunload', () => {
  input.dispose()
  view.dispose()
  soundscape.dispose()
})

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Cube Flip could not find ${selector}.`)
  return element
}
