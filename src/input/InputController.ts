import type { FlipDirection } from '../simulation/gameState'
import { MAX_USER_ZOOM, MIN_USER_ZOOM } from '../render/theme'

export type InputAction =
  | { type: 'select'; cubeId: number }
  | { type: 'move'; direction: FlipDirection }
  | { type: 'rotate-camera'; step: -1 | 1 }
  | { type: 'zoom'; zoom: number }

export interface InputControllerCallbacks {
  onTap?: () => void
  onAction: (action: InputAction) => void
  onUnlockAudio: () => void
  isInputBlocked: () => boolean
  pickCube: (event: PointerEvent) => number | null
  directionForSwipe: (dx: number, dy: number) => FlipDirection
  getTargetZoom: () => number
}

const SWIPE_THRESHOLD = 24

export class InputController {
  private readonly element: HTMLElement
  private readonly callbacks: InputControllerCallbacks
  private readonly activePointers = new Map<number, { x: number; y: number }>()
  private pointerStart: { x: number; y: number; cubeId: number | null; pointerId: number } | null = null
  private isPinching = false
  private pinchStartDistance = 0
  private pinchStartZoom = 1

  constructor(element: HTMLElement, callbacks: InputControllerCallbacks) {
    this.element = element
    this.callbacks = callbacks
    element.addEventListener('pointerdown', this.handlePointerDown)
    element.addEventListener('pointermove', this.handlePointerMove)
    element.addEventListener('pointerup', this.handlePointerUp)
    element.addEventListener('pointercancel', this.handlePointerCancel)
    element.addEventListener('wheel', this.handleWheel, { passive: false })
    window.addEventListener('keydown', this.handleKeyDown)
  }

  dispose(): void {
    this.element.removeEventListener('pointerdown', this.handlePointerDown)
    this.element.removeEventListener('pointermove', this.handlePointerMove)
    this.element.removeEventListener('pointerup', this.handlePointerUp)
    this.element.removeEventListener('pointercancel', this.handlePointerCancel)
    this.element.removeEventListener('wheel', this.handleWheel)
    window.removeEventListener('keydown', this.handleKeyDown)
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.callbacks.onUnlockAudio()
    this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    this.element.setPointerCapture(event.pointerId)

    if (this.activePointers.size >= 2) {
      this.isPinching = true
      this.pinchStartDistance = this.activePointerDistance()
      this.pinchStartZoom = this.callbacks.getTargetZoom()
      this.pointerStart = null
      return
    }

    if (this.callbacks.isInputBlocked()) return
    const cubeId = this.callbacks.pickCube(event)
    this.pointerStart = { x: event.clientX, y: event.clientY, cubeId, pointerId: event.pointerId }
    if (cubeId !== null) this.callbacks.onAction({ type: 'select', cubeId })
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.activePointers.has(event.pointerId)) return
    this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (!this.isPinching || this.activePointers.size < 2 || this.pinchStartDistance <= 0) return
    const distance = this.activePointerDistance()
    if (distance <= 0) return
    const zoom = THREEClamp(
      this.pinchStartZoom * this.pinchStartDistance / distance,
      MIN_USER_ZOOM,
      MAX_USER_ZOOM,
    )
    this.callbacks.onAction({ type: 'zoom', zoom })
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const wasPinching = this.isPinching
    this.releasePointer(event)
    if (wasPinching) {
      this.pointerStart = null
      if (this.activePointers.size < 2) this.isPinching = false
      return
    }
    if (!this.pointerStart || this.pointerStart.pointerId !== event.pointerId) return
    const dx = event.clientX - this.pointerStart.x
    const dy = event.clientY - this.pointerStart.y
    const distance = Math.hypot(dx, dy)
    const startCubeId = this.pointerStart.cubeId
    this.pointerStart = null
    if (distance < SWIPE_THRESHOLD) {
      if (startCubeId === null || this.callbacks.isInputBlocked()) return
      if (this.callbacks.onTap) this.callbacks.onTap()
      else this.callbacks.onAction({ type: 'select', cubeId: startCubeId })
      return
    }
    if (this.callbacks.isInputBlocked()) return
    if (startCubeId === null) {
      if (Math.abs(dx) >= Math.abs(dy) * 0.75) {
        this.callbacks.onAction({ type: 'rotate-camera', step: dx > 0 ? 1 : -1 })
      }
      return
    }
    this.callbacks.onAction({
      type: 'move',
      direction: this.callbacks.directionForSwipe(dx, dy),
    })
  }

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    this.releasePointer(event)
    this.pointerStart = null
    if (this.activePointers.size < 2) this.isPinching = false
  }

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault()
    const zoom = THREEClamp(
      this.callbacks.getTargetZoom() * Math.exp(event.deltaY * 0.0012),
      MIN_USER_ZOOM,
      MAX_USER_ZOOM,
    )
    this.callbacks.onAction({ type: 'zoom', zoom })
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof Element && event.target.closest('dialog[open]')) return
    if (event.target instanceof HTMLSelectElement) return
    this.callbacks.onUnlockAudio()
    const key = event.key.toLowerCase()
    if (key === 'q' || key === 'e') {
      if (!this.callbacks.isInputBlocked()) {
        this.callbacks.onAction({ type: 'rotate-camera', step: key === 'e' ? 1 : -1 })
      }
      return
    }
  }

  private activePointerDistance(): number {
    const points = [...this.activePointers.values()]
    if (points.length < 2 || !points[0] || !points[1]) return 0
    return Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
  }

  private releasePointer(event: PointerEvent): void {
    this.activePointers.delete(event.pointerId)
    if (this.element.hasPointerCapture(event.pointerId)) {
      this.element.releasePointerCapture(event.pointerId)
    }
  }
}

function THREEClamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}
