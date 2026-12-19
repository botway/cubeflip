import * as THREE from 'three'
import type {
  CubeState,
  FaceId,
  FlipDirection,
  FlipResult,
  MatchBand,
  PromotionResult,
} from '../simulation/gameState'
import { BoardView } from './BoardView'
import {
  CubeView,
  type CubeViewCallbacks,
  type PendingMergeAnimation,
  type StackMergeStart,
} from './CubeView'
import {
  CAMERA_HEIGHT,
  CUBE_SPACING,
  MAX_USER_ZOOM,
  MIN_USER_ZOOM,
} from './theme'

export class GameView {
  readonly element: HTMLElement
  readonly board: BoardView

  private readonly scene: THREE.Scene
  private readonly camera: THREE.OrthographicCamera
  private readonly renderer: THREE.WebGLRenderer
  private readonly cubeView: CubeView
  private readonly cameraRadius: number
  private readonly cameraFocus = new THREE.Vector3()
  private readonly targetCameraFocus = new THREE.Vector3()
  private cameraAngle: number
  private targetCameraAngle: number
  private userZoom = 1
  private targetUserZoom = 1
  private autoViewHeight = 7
  private viewportWidth = 1
  private viewportHeight = 1
  private boardRotationSteps = 0
  private elapsedTime = 0
  private previousTime = performance.now()
  private cameraMoving = false
  private animationFrame: ((time: number) => void) | null = null

  constructor(element: HTMLElement, callbacks: CubeViewCallbacks = {
    onRollComplete: () => undefined,
    onToppleComplete: () => undefined,
    onStackAnimationsComplete: () => undefined,
    onSpawnRiseComplete: () => undefined,
    onPromotionComplete: () => undefined,
  }) {
    this.element = element
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#0b1020')
    this.scene.fog = new THREE.Fog('#0b1020', 13, 900)

    this.camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 5000)
    this.camera.position.set(7.5, CAMERA_HEIGHT, 7.5)
    this.camera.lookAt(0, 0, 0)
    this.cameraRadius = Math.hypot(this.camera.position.x, this.camera.position.z)
    this.cameraAngle = Math.atan2(this.camera.position.z, this.camera.position.x)
    this.targetCameraAngle = this.cameraAngle

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.domElement.setAttribute('aria-label', 'Swipe the colored cubes to rotate them')
    this.element.appendChild(this.renderer.domElement)

    this.scene.add(new THREE.HemisphereLight('#c9e7ff', '#15203c', 2.15))
    const keyLight = new THREE.DirectionalLight('#fff4df', 3.6)
    keyLight.position.set(5, 11, 7)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -7
    keyLight.shadow.camera.right = 7
    keyLight.shadow.camera.top = 7
    keyLight.shadow.camera.bottom = -7
    this.scene.add(keyLight)

    this.board = new BoardView(this.scene, this.renderer)
    this.cubeView = new CubeView(this.scene, this.renderer, this.board, callbacks)
    window.addEventListener('resize', this.handleResize)
  }

  setAnimationCallbacks(callbacks: CubeViewCallbacks): void {
    this.cubeView.setCallbacks(callbacks)
  }

  sync(cubes: readonly CubeState[], reset = false): void {
    this.cubeView.syncState(cubes)
    this.board.sync(cubes, reset)
    if (reset) this.cubeView.rebuildAll(cubes)
    this.targetCameraFocus.copy(this.board.targetFocus)
    this.resize(cubes)
  }

  rebuild(cubes: readonly CubeState[]): void {
    this.board.sync(cubes, true)
    this.cubeView.rebuildAll(cubes)
    this.targetCameraFocus.copy(this.board.targetFocus)
    this.resize(cubes)
  }

  refreshCubes(cubeIds: readonly number[], cubes: readonly CubeState[]): void {
    this.cubeView.syncState(cubes)
    this.cubeView.refreshCubes(cubeIds)
    this.resize(cubes)
  }

  selectCube(cubeId: number): void {
    this.cubeView.selectCube(cubeId)
  }

  clearSelection(): void {
    this.cubeView.clearSelection()
  }

  get selectedCubeId(): number | null {
    return this.cubeView.selectedId
  }

  get isInputBlocked(): boolean {
    return this.cameraMoving || this.cubeView.isInputBlocked
  }

  get canRevealSpawn(): boolean {
    return !this.cubeView.hasMotion
      && !this.cubeView.hasStackAnimations
  }

  beginRoll(
    cubeId: number,
    direction: FlipDirection,
    pendingMerge: PendingMergeAnimation | null,
    prePromotionTarget?: { row: number; column: number },
  ): void {
    this.cubeView.beginRoll(cubeId, direction, pendingMerge, prePromotionTarget)
  }

  beginTopple(result: FlipResult): void {
    this.cubeView.beginTopple(result)
  }

  setToppleSurface(surface: CubeView['toppleSurface']) {
    this.cubeView.toppleSurface = surface
  }

  setScoreHandler(handler: NonNullable<CubeView['onScore']>): void {
    this.cubeView.onScore = handler
  }

  project(position: THREE.Vector3): THREE.Vector3 {
    return position.clone().project(this.camera)
  }

  beginStackMerge(cubeId: number, matchingBands: MatchBand[], stackHeight: number, points: number): StackMergeStart {
    return this.cubeView.beginStackMerge(cubeId, matchingBands, stackHeight, points)
  }

  showStackNotes(cubeId: number, notes: Array<{
    name: string
    color: FaceId
    level?: number
    delay?: number
  }>): void {
    this.cubeView.showStackNotes(cubeId, notes)
  }

  setNoteFeedbackEnabled(enabled: boolean): void {
    this.cubeView.setNoteFeedbackEnabled(enabled)
  }

  showPromotionNotes(cubeId: number, notes: Array<{ name: string; color: FaceId }>): void {
    this.cubeView.showPromotionNotes(cubeId, notes)
  }

  beginPromotion(promotion: PromotionResult, matchingBands: readonly MatchBand[]): void {
    this.cubeView.beginPromotion(promotion, matchingBands)
  }

  showPromotionChord(cubeId: number, chordName: string, color: FaceId): void {
    this.cubeView.showPromotionChord(cubeId, chordName, color)
  }

  beginSpawn(cubeId: number): void {
    this.cubeView.beginSpawn(cubeId)
  }

  setPendingMerge(cubeId: number, pendingMerge: PendingMergeAnimation): void {
    this.cubeView.setPendingMerge(cubeId, pendingMerge)
  }

  flashMatches(cubeId: number, matchingCubeIds: readonly number[]): void {
    this.cubeView.flashMatches(cubeId, matchingCubeIds)
  }

  get faceMaterials() { return this.cubeView.faceMaterials }

  pickObjects(event: PointerEvent, objects: THREE.Object3D[]) {
    const bounds = this.renderer.domElement.getBoundingClientRect()
    const pointer = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(pointer, this.camera)
    return raycaster.intersectObjects(objects, false)[0]
  }

  pickCube(event: PointerEvent, onLayer?: (level: number) => void): number | null {
    const hit = this.pickObjects(event, this.cubeView.meshes)
    if (hit) onLayer?.(hit.object.userData.level ?? 0)
    return typeof hit?.object.userData.cubeId === 'number' ? hit.object.userData.cubeId : null
  }

  directionForSwipe(dx: number, dy: number): FlipDirection {
    const swipe = new THREE.Vector2(dx, dy).normalize()
    const origin = new THREE.Vector3(0, 0.6, 0).project(this.camera)
    const candidates: Array<{ direction: FlipDirection; point: THREE.Vector3 }> = [
      { direction: 'east', point: new THREE.Vector3(1, 0.6, 0) },
      { direction: 'west', point: new THREE.Vector3(-1, 0.6, 0) },
      { direction: 'south', point: new THREE.Vector3(0, 0.6, 1) },
      { direction: 'north', point: new THREE.Vector3(0, 0.6, -1) },
    ]
    let bestDirection: FlipDirection = 'east'
    let bestDot = -Infinity
    for (const { direction, point } of candidates) {
      const projected = point.project(this.camera)
      const vector = new THREE.Vector2(projected.x - origin.x, -(projected.y - origin.y)).normalize()
      const dot = swipe.dot(vector)
      if (dot > bestDot) {
        bestDot = dot
        bestDirection = direction
      }
    }
    return bestDirection
  }

  rotateCamera(step: -1 | 1): void {
    this.boardRotationSteps += step
    this.targetCameraAngle += step * Math.PI / 2
    this.cameraMoving = true
  }

  setZoom(zoom: number): void {
    this.targetUserZoom = THREE.MathUtils.clamp(zoom, MIN_USER_ZOOM, MAX_USER_ZOOM)
  }

  get targetZoom(): number {
    return this.targetUserZoom
  }

  get rotationDegrees(): number {
    return this.boardRotationSteps * 90
  }

  prepareEffect(group: THREE.Group): void {
    this.renderer.compile(group, this.camera, this.scene)
  }

  private redraw = true

  start(onFrame: () => void | boolean): void {
    this.previousTime = performance.now()
    this.animationFrame = (time) => {
      const delta = Math.min((time - this.previousTime) / 1000, 0.05)
      this.previousTime = time
      this.elapsedTime += delta
      const cameraChanged = this.redraw || this.cameraAngle !== this.targetCameraAngle ||
        this.userZoom !== this.targetUserZoom || this.cameraFocus.distanceToSquared(this.targetCameraFocus) > 1e-10
      this.advanceCamera(delta)
      this.cubeView.update(delta)
      // Only views that explicitly report an unchanged frame can skip a draw.
      if (onFrame() === false && !cameraChanged && !this.redraw) return
      this.redraw = false
      this.cubeView.updateSelector(this.elapsedTime)
      this.renderer.render(this.scene, this.camera)
    }
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    this.updateAnimationLoop()
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize)
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    this.renderer.setAnimationLoop(null)
    this.cubeView.dispose()
    this.board.dispose()
    this.renderer.dispose()
  }

  private readonly handleResize = (): void => {
    this.resize(this.cubeViewState)
  }

  private readonly handleVisibilityChange = (): void => {
    this.redraw = true
    this.previousTime = performance.now()
    this.updateAnimationLoop()
  }

  private cubeViewState: readonly CubeState[] = []

  private updateAnimationLoop(): void {
    this.renderer.setAnimationLoop(document.hidden ? null : this.animationFrame)
  }

  private contentHeight = 1

  frameContent(height: number, snap = false) {
    this.contentHeight = height
    this.resize(this.cubeViewState)
    if (snap) this.cameraFocus.copy(this.targetCameraFocus)
  }

  private resize(cubes: readonly CubeState[]): void {
    this.redraw = true
    this.cubeViewState = cubes
    this.viewportWidth = this.element.clientWidth
    this.viewportHeight = this.element.clientHeight
    const aspect = this.viewportWidth / Math.max(this.viewportHeight, 1)
    const tallestStack = cubes.reduce(
      (tallest, cube) => cube.active ? Math.max(tallest, cube.height, cube.size ?? 1) : tallest,
      this.contentHeight,
    )
    const stackAllowance = Math.max(0, tallestStack - 2) * 0.72
    const baseViewHeight = aspect < 0.8 ? 10.8 : this.viewportWidth < 640 ? 7.7 : 7
    const bounds = this.board.boardBounds
    const boardWorldWidth = (bounds.maxColumn - bounds.minColumn + 1) * CUBE_SPACING
    const boardWorldDepth = (bounds.maxRow - bounds.minRow + 1) * CUBE_SPACING
    const boardDiagonal = Math.hypot(boardWorldWidth, boardWorldDepth) + 1.2
    this.autoViewHeight = Math.max(
      baseViewHeight,
      boardDiagonal * 0.72,
      boardDiagonal / Math.max(aspect, 0.45),
    ) + stackAllowance
    if (this.board.fixedSize) {
      // Center the projected vertical span, including towers on the far edge.
      this.targetCameraFocus.y = tallestStack * 0.46
      this.autoViewHeight = Math.max(boardDiagonal / aspect, boardDiagonal * 0.65 + tallestStack * 0.73)
    }
    this.applyCameraFrustum()
    // setSize writes canvas.width/height, resetting the drawing buffer even on a no-op.
    const ratio = this.renderer.getPixelRatio()
    const canvas = this.renderer.domElement
    if (canvas.width !== Math.floor(this.viewportWidth * ratio)
      || canvas.height !== Math.floor(this.viewportHeight * ratio)) {
      this.renderer.setSize(this.viewportWidth, this.viewportHeight, false)
    }
  }

  private applyCameraFrustum(): void {
    const aspect = this.viewportWidth / Math.max(this.viewportHeight, 1)
    const viewHeight = this.autoViewHeight * this.userZoom
    this.camera.left = -(viewHeight * aspect) / 2
    this.camera.right = (viewHeight * aspect) / 2
    this.camera.top = viewHeight / 2
    this.camera.bottom = -viewHeight / 2
    this.camera.updateProjectionMatrix()
  }

  private advanceCamera(delta: number): void {
    const cameraDifference = this.targetCameraAngle - this.cameraAngle
    const zoomDifference = this.targetUserZoom - this.userZoom
    this.cameraFocus.lerp(this.targetCameraFocus, 1 - Math.exp(-7 * delta))
    this.cameraMoving = Math.abs(cameraDifference) > 0.001
    if (this.cameraMoving) {
      this.cameraAngle += cameraDifference * (1 - Math.exp(-10 * delta))
    } else {
      this.cameraAngle = this.targetCameraAngle
    }
    if (Math.abs(zoomDifference) > 0.0005) {
      this.userZoom += zoomDifference * (1 - Math.exp(-12 * delta))
      this.applyCameraFrustum()
    } else if (this.userZoom !== this.targetUserZoom) {
      this.userZoom = this.targetUserZoom
      this.applyCameraFrustum()
    }
    this.camera.position.x = this.cameraFocus.x + Math.cos(this.cameraAngle) * this.cameraRadius
    this.camera.position.z = this.cameraFocus.z + Math.sin(this.cameraAngle) * this.cameraRadius
    if (this.board.fixedSize) this.camera.position.y = CAMERA_HEIGHT + this.cameraFocus.y
    this.camera.lookAt(this.cameraFocus)
    this.board.coverVisibleFloor(
      this.cameraFocus,
      this.autoViewHeight * this.userZoom,
      this.viewportWidth / Math.max(this.viewportHeight, 1),
    )
  }
}
