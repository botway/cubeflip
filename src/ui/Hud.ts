import type { KeyId, ScaleId } from '../audio/soundscape'

const HAS_SEEN_HELP_STORAGE_KEY = 'cube-flip.has-seen-help'

export interface SoundCharacterPosition {
  x: number
  y: number
}

export class Hud {
  private readonly scaleSelect: HTMLSelectElement
  private readonly keySelect: HTMLSelectElement
  private readonly helpButton: HTMLButtonElement
  private readonly helpDialog: HTMLDialogElement
  private readonly helpCloseButton: HTMLButtonElement
  private readonly characterButton: HTMLButtonElement
  private readonly characterPanel: HTMLElement
  private readonly characterPad: HTMLElement
  private readonly characterKnob: HTMLElement
  private readonly noteVisibilityButton: HTMLButtonElement
  private scaleHandler: (scaleId: ScaleId) => void = () => undefined
  private keyHandler: (keyId: KeyId) => void = () => undefined
  private characterHandler: (position: SoundCharacterPosition, settled: boolean) => void = () => undefined
  private noteVisibilityHandler: (visible: boolean) => void = () => undefined
  private characterPosition: SoundCharacterPosition = { x: 0.25, y: 0.25 }
  private notesVisible = false

  constructor(root: ParentNode = document) {
    this.scaleSelect = this.requireElement<HTMLSelectElement>(root, '#scale')
    this.keySelect = this.requireElement<HTMLSelectElement>(root, '#key')
    this.helpButton = this.requireElement<HTMLButtonElement>(root, '#help')
    this.helpDialog = this.requireElement<HTMLDialogElement>(root, '#help-dialog')
    this.helpCloseButton = this.requireElement<HTMLButtonElement>(root, '#help-close')
    this.characterButton = this.requireElement<HTMLButtonElement>(root, '#sound-character')
    this.characterPanel = this.requireElement<HTMLElement>(root, '#sound-character-panel')
    this.characterPad = this.requireElement<HTMLElement>(root, '#character-pad')
    this.characterKnob = this.requireElement<HTMLElement>(root, '#character-knob')
    this.noteVisibilityButton = this.requireElement<HTMLButtonElement>(root, '#note-visibility')
    this.scaleSelect.addEventListener('change', () => this.scaleHandler(this.scaleSelect.value as ScaleId))
    this.keySelect.addEventListener('change', () => this.keyHandler(this.keySelect.value as KeyId))
    this.helpButton.addEventListener('click', () => this.helpDialog.showModal())
    this.helpCloseButton.addEventListener('click', () => this.helpDialog.close())
    this.helpDialog.addEventListener('click', (event) => {
      if (event.target === this.helpDialog) this.helpDialog.close()
    })
    this.characterButton.addEventListener('click', () => this.toggleCharacterPanel())
    this.noteVisibilityButton.addEventListener('click', () => this.setNotesVisible(!this.notesVisible))
    this.characterPad.addEventListener('pointerdown', (event) => {
      this.characterPad.setPointerCapture(event.pointerId)
      this.setCharacterFromPointer(event, false)
    })
    this.characterPad.addEventListener('pointermove', (event) => {
      if (this.characterPad.hasPointerCapture(event.pointerId)) this.setCharacterFromPointer(event, false)
    })
    this.characterPad.addEventListener('pointerup', (event) => {
      if (this.characterPad.hasPointerCapture(event.pointerId)) this.setCharacterFromPointer(event, true)
    })
    this.characterPad.addEventListener('pointercancel', (event) => {
      if (this.characterPad.hasPointerCapture(event.pointerId)) this.setCharacterFromPointer(event, true)
    })
    this.characterPad.addEventListener('keydown', (event) => this.handleCharacterKey(event))
    this.renderCharacterPosition()
    this.showHelpOnFirstVisit()
  }

  setScaleHandler(handler: (scaleId: ScaleId) => void): void {
    this.scaleHandler = handler
  }

  setScale(scaleId: ScaleId): void {
    this.scaleSelect.value = scaleId
  }

  setKeyHandler(handler: (keyId: KeyId) => void): void {
    this.keyHandler = handler
  }

  setKey(keyId: KeyId): void {
    this.keySelect.value = keyId
  }

  setSoundCharacterHandler(
    handler: (position: SoundCharacterPosition, settled: boolean) => void,
  ): void {
    this.characterHandler = handler
    this.characterHandler(this.characterPosition, false)
  }

  setNoteVisibilityHandler(handler: (visible: boolean) => void): void {
    this.noteVisibilityHandler = handler
    this.noteVisibilityHandler(this.notesVisible)
  }

  private toggleCharacterPanel(): void {
    const isOpening = this.characterPanel.hidden
    this.characterPanel.hidden = !isOpening
    this.characterButton.setAttribute('aria-expanded', String(isOpening))
    if (isOpening) this.characterPad.focus()
  }

  private showHelpOnFirstVisit(): void {
    try {
      if (window.localStorage.getItem(HAS_SEEN_HELP_STORAGE_KEY)) return
      window.localStorage.setItem(HAS_SEEN_HELP_STORAGE_KEY, 'true')
    } catch {
      // Privacy-restricted browsers can deny storage access; show the introduction
      // without persisting it rather than preventing the dialog from opening.
    }
    queueMicrotask(() => this.helpDialog.showModal())
  }

  private setNotesVisible(visible: boolean): void {
    this.notesVisible = visible
    this.noteVisibilityButton.textContent = visible ? 'Hide notes' : 'Show notes'
    this.noteVisibilityButton.setAttribute('aria-pressed', String(visible))
    this.noteVisibilityHandler(visible)
  }

  private setCharacterFromPointer(event: PointerEvent, settled: boolean): void {
    const bounds = this.characterPad.getBoundingClientRect()
    this.setCharacterPosition({
      x: (event.clientX - bounds.left) / bounds.width,
      y: 1 - (event.clientY - bounds.top) / bounds.height,
    }, settled)
  }

  private handleCharacterKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 0.1 : 0.05
    const { x, y } = this.characterPosition
    const next = event.key === 'ArrowLeft' ? { x: x - step, y }
      : event.key === 'ArrowRight' ? { x: x + step, y }
        : event.key === 'ArrowDown' ? { x, y: y - step }
          : event.key === 'ArrowUp' ? { x, y: y + step }
            : null
    if (!next) return
    event.preventDefault()
    this.setCharacterPosition(next, true)
  }

  private setCharacterPosition(position: SoundCharacterPosition, settled: boolean): void {
    this.characterPosition = {
      x: Math.max(0, Math.min(1, position.x)),
      y: Math.max(0, Math.min(1, position.y)),
    }
    this.renderCharacterPosition()
    this.characterHandler(this.characterPosition, settled)
  }

  private renderCharacterPosition(): void {
    const { x, y } = this.characterPosition
    const name = this.nameForCharacterPosition()
    this.characterKnob.style.left = `${x * 100}%`
    this.characterKnob.style.top = `${(1 - y) * 100}%`
    this.characterPad.setAttribute('aria-valuenow', String(Math.round((x + y) * 50)))
    this.characterPad.setAttribute('aria-valuetext', name)
  }

  private nameForCharacterPosition(): string {
    const { x, y } = this.characterPosition
    if (x < 0.5 && y < 0.5) return 'Hearth'
    if (x >= 0.5 && y < 0.5) return 'Spark'
    if (x < 0.5) return 'Mist'
    return 'Halo'
  }

  private requireElement<T extends Element>(root: ParentNode, selector: string): T {
    const element = root.querySelector<T>(selector)
    if (!element) throw new Error(`Cube Flip could not find ${selector}.`)
    return element
  }
}
