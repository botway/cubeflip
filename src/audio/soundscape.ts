import type { FaceId } from '../simulation/gameState'

const DEFAULT_ROOT_MIDI = 50 // D3
const SCALE_SPAN = 14
const DUB_ROOT_OCTAVE_OFFSET = -7
const DUB_CHORD_STEPS = [0, 2, 4, 6, 8] as const
const DUB_VOICE_WEIGHTS = [1, 0.88, 0.96, 0.72, 0.55] as const

interface CubeTimbre {
  transientFundamental: OscillatorType
  transientAccent: OscillatorType
  accentRatio: number
  accentGain: number
  attack: number
  filterPeak: number
  filterFloor: number
  droneFundamental: OscillatorType
  droneAccent: OscillatorType
  droneAccentRatio: number
  droneAccentGain: number
  detune: number
}

interface SoundCharacter {
  transientLevel: number
  dry: number
  brightness: number
  accent: number
  subGain: number
  airGain: number
  triangleLayer: number
  sawLayer: number
  squareLayer: number
  layerLfoDepth: number
  texture: number
  resonance: number
  resonanceBoost: number
  filterLfoRate: number
  filterLfoDepth: number
  attack: number
  detune: number
  reverb: number
  delay: number
  droneLevel: number
  droneBrightness: number
  droneMotion: number
  droneNoise: number
  droneLength: number
}

interface SoundCharacterPosition {
  x: number
  y: number
}

const SOUND_CHARACTERS = {
  hearth: {
    transientLevel: 0.95, dry: 1.05, brightness: 0.36, accent: 0.32,
    subGain: 0.42, airGain: 0.03, triangleLayer: 0.1, sawLayer: 0.02, squareLayer: 0.01,
    layerLfoDepth: 0.12, texture: 0.015,
    resonance: 8, resonanceBoost: 14, filterLfoRate: 0.085, filterLfoDepth: 0.92,
    attack: 1.75, detune: 1.35,
    reverb: 0.08, delay: 0.06, droneLevel: 0.82, droneBrightness: 0.34,
    droneMotion: 0.5, droneNoise: 0.32, droneLength: 0.78,
  },
  spark: {
    transientLevel: 1.2, dry: 0.98, brightness: 2.15, accent: 2.2,
    subGain: 0.05, airGain: 0.46, triangleLayer: 0.48, sawLayer: 0.34, squareLayer: 0.16,
    layerLfoDepth: 0.3, texture: 0.05,
    resonance: 0.7, resonanceBoost: 0, filterLfoRate: 0.7, filterLfoDepth: 0.38,
    attack: 0.38, detune: 0.42,
    reverb: 0.22, delay: 0.14, droneLevel: 0.62, droneBrightness: 1.7,
    droneMotion: 0.66, droneNoise: 0.2, droneLength: 0.62,
  },
  mist: {
    transientLevel: 0.58, dry: 0.26, brightness: 0.28, accent: 0.42,
    subGain: 0.34, airGain: 0.06, triangleLayer: 0.05, sawLayer: 0.02, squareLayer: 0.01,
    layerLfoDepth: 0.45, texture: 0.5,
    resonance: 6, resonanceBoost: 12, filterLfoRate: 0.16, filterLfoDepth: 1.35,
    attack: 2.6, detune: 2.05,
    reverb: 1.8, delay: 0.92, droneLevel: 1.18, droneBrightness: 0.3,
    droneMotion: 1.5, droneNoise: 1.45, droneLength: 1.38,
  },
  halo: {
    transientLevel: 0.88, dry: 0.48, brightness: 2.6, accent: 2.85,
    subGain: 0.04, airGain: 0.62, triangleLayer: 0.35, sawLayer: 0.5, squareLayer: 0.16,
    layerLfoDepth: 0.55, texture: 0.14,
    resonance: 1.35, resonanceBoost: 3.5, filterLfoRate: 0.32, filterLfoDepth: 1.08,
    attack: 0.62, detune: 0.72,
    reverb: 2.55, delay: 1.35, droneLevel: 1.02, droneBrightness: 2.35,
    droneMotion: 1.28, droneNoise: 0.76, droneLength: 1.16,
  },
} as const satisfies Record<string, SoundCharacter>

const DEFAULT_CHARACTER_POSITION: SoundCharacterPosition = { x: 0.25, y: 0.25 }

function mixCharacterValue(
  position: SoundCharacterPosition,
  key: keyof SoundCharacter,
): number {
  const { x, y } = position
  const hearth = SOUND_CHARACTERS.hearth[key]
  const spark = SOUND_CHARACTERS.spark[key]
  const mist = SOUND_CHARACTERS.mist[key]
  const halo = SOUND_CHARACTERS.halo[key]
  return hearth * (1 - x) * (1 - y)
    + spark * x * (1 - y)
    + mist * (1 - x) * y
    + halo * x * y
}

function blendedSoundCharacter(position: SoundCharacterPosition): SoundCharacter {
  return {
    transientLevel: mixCharacterValue(position, 'transientLevel'),
    dry: mixCharacterValue(position, 'dry'),
    brightness: mixCharacterValue(position, 'brightness'),
    accent: mixCharacterValue(position, 'accent'),
    subGain: mixCharacterValue(position, 'subGain'),
    airGain: mixCharacterValue(position, 'airGain'),
    triangleLayer: mixCharacterValue(position, 'triangleLayer'),
    sawLayer: mixCharacterValue(position, 'sawLayer'),
    squareLayer: mixCharacterValue(position, 'squareLayer'),
    layerLfoDepth: mixCharacterValue(position, 'layerLfoDepth'),
    texture: mixCharacterValue(position, 'texture'),
    resonance: mixCharacterValue(position, 'resonance'),
    resonanceBoost: mixCharacterValue(position, 'resonanceBoost'),
    filterLfoRate: mixCharacterValue(position, 'filterLfoRate'),
    filterLfoDepth: mixCharacterValue(position, 'filterLfoDepth'),
    attack: mixCharacterValue(position, 'attack'),
    detune: mixCharacterValue(position, 'detune'),
    reverb: mixCharacterValue(position, 'reverb'),
    delay: mixCharacterValue(position, 'delay'),
    droneLevel: mixCharacterValue(position, 'droneLevel'),
    droneBrightness: mixCharacterValue(position, 'droneBrightness'),
    droneMotion: mixCharacterValue(position, 'droneMotion'),
    droneNoise: mixCharacterValue(position, 'droneNoise'),
    droneLength: mixCharacterValue(position, 'droneLength'),
  }
}

// Each face color has a soft, related voice so mixed towers remain musical.
const CUBE_TIMBRES: Record<FaceId, CubeTimbre> = {
  0: { // coral: velvet bell
    transientFundamental: 'sine', transientAccent: 'triangle', accentRatio: 2,
    accentGain: 0.14, attack: 0.022, filterPeak: 2700, filterFloor: 780,
    droneFundamental: 'sine', droneAccent: 'triangle', droneAccentRatio: 2,
    droneAccentGain: 0.2, detune: -6,
  },
  1: { // amber: warm mallet
    transientFundamental: 'triangle', transientAccent: 'sine', accentRatio: 1.5,
    accentGain: 0.12, attack: 0.012, filterPeak: 2350, filterFloor: 690,
    droneFundamental: 'triangle', droneAccent: 'sine', droneAccentRatio: 1.5,
    droneAccentGain: 0.16, detune: -4,
  },
  2: { // blue: rounded flute
    transientFundamental: 'sine', transientAccent: 'sine', accentRatio: 2,
    accentGain: 0.1, attack: 0.035, filterPeak: 3000, filterFloor: 980,
    droneFundamental: 'sine', droneAccent: 'sine', droneAccentRatio: 2,
    droneAccentGain: 0.12, detune: -3,
  },
  3: { // green: soft reed
    transientFundamental: 'triangle', transientAccent: 'triangle', accentRatio: 0.5,
    accentGain: 0.1, attack: 0.028, filterPeak: 2050, filterFloor: 640,
    droneFundamental: 'triangle', droneAccent: 'triangle', droneAccentRatio: 0.5,
    droneAccentGain: 0.14, detune: -5,
  },
  4: { // violet: quiet organ
    transientFundamental: 'sine', transientAccent: 'triangle', accentRatio: 1,
    accentGain: 0.09, attack: 0.045, filterPeak: 2250, filterFloor: 720,
    droneFundamental: 'sine', droneAccent: 'triangle', droneAccentRatio: 1,
    droneAccentGain: 0.13, detune: -7,
  },
  5: { // cyan: airy chime
    transientFundamental: 'triangle', transientAccent: 'sine', accentRatio: 3,
    accentGain: 0.09, attack: 0.018, filterPeak: 2850, filterFloor: 900,
    droneFundamental: 'triangle', droneAccent: 'sine', droneAccentRatio: 3,
    droneAccentGain: 0.11, detune: -2,
  },
}

export interface SoundScale {
  id: string
  name: string
  intervals: readonly number[]
  noteNames: readonly string[]
}

export const SOUND_SCALES = [
  {
    id: 'lydian',
    name: 'D Lydian',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    noteNames: ['D', 'E', 'F♯', 'G♯', 'A', 'B', 'C♯'],
  },
  {
    id: 'major',
    name: 'D Major',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    noteNames: ['D', 'E', 'F♯', 'G', 'A', 'B', 'C♯'],
  },
  {
    id: 'aeolian',
    name: 'D Aeolian',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    noteNames: ['D', 'E', 'F', 'G', 'A', 'B♭', 'C'],
  },
  {
    id: 'dorian',
    name: 'D Dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    noteNames: ['D', 'E', 'F', 'G', 'A', 'B', 'C'],
  },
  {
    id: 'major-pentatonic',
    name: 'D Major Pentatonic',
    intervals: [0, 2, 4, 7, 9],
    noteNames: ['D', 'E', 'F♯', 'A', 'B'],
  },
  {
    id: 'minor-pentatonic',
    name: 'D Minor Pentatonic',
    intervals: [0, 3, 5, 7, 10],
    noteNames: ['D', 'F', 'G', 'A', 'C'],
  },
  {
    id: 'mixolydian',
    name: 'D Mixolydian',
    intervals: [0, 2, 4, 5, 7, 9, 10],
    noteNames: ['D', 'E', 'F♯', 'G', 'A', 'B', 'C'],
  },
  {
    id: 'hirajoshi',
    name: 'D Hirajōshi',
    intervals: [0, 2, 3, 7, 8],
    noteNames: ['D', 'E', 'F', 'A', 'B♭'],
  },
  {
    id: 'yaman',
    name: 'Raga Yaman',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    noteNames: ['D', 'E', 'F♯', 'G♯', 'A', 'B', 'C♯'],
  },
] as const satisfies readonly SoundScale[]

export type ScaleId = (typeof SOUND_SCALES)[number]['id']

let activeScale: SoundScale = SOUND_SCALES[0]

export const SOUND_KEYS = [
  { id: 'c', name: 'C', midi: 48 },
  { id: 'c-sharp', name: 'C♯', midi: 49 },
  { id: 'd', name: 'D', midi: DEFAULT_ROOT_MIDI },
  { id: 'd-sharp', name: 'D♯', midi: 51 },
  { id: 'e', name: 'E', midi: 52 },
  { id: 'f', name: 'F', midi: 53 },
  { id: 'f-sharp', name: 'F♯', midi: 54 },
  { id: 'g', name: 'G', midi: 55 },
  { id: 'g-sharp', name: 'G♯', midi: 56 },
  { id: 'a', name: 'A', midi: 57 },
  { id: 'a-sharp', name: 'A♯', midi: 58 },
  { id: 'b', name: 'B', midi: 59 },
] as const

export type KeyId = (typeof SOUND_KEYS)[number]['id']

const CHROMATIC_NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const
let activeKey: (typeof SOUND_KEYS)[number] = SOUND_KEYS[2]

export interface TileTone {
  frequency: number
  name: string
  paletteIndex: number
  scaleStep: number
}

export interface DroneStack {
  id: number
  row: number
  column: number
  height: number
  colors: FaceId[]
}

export interface DubCube {
  id: number
  row: number
  column: number
  color: FaceId
}

interface DroneVoice {
  output: GainNode
  sources: Array<OscillatorNode | AudioBufferSourceNode>
  lfo: OscillatorNode
  filter: BiquadFilterNode
  filterFrequencyBase: number
  resonator: BiquadFilterNode
  resonatorFrequencyBase: number
  resonatorLfoDepth: GainNode
  filterLfoDepth: GainNode
  reverbBreathDepth: GainNode
  voiceBreathDepth: GainNode

  lfoDepthBase: number
  stackBreathBase: number
  dryGain: GainNode
  reverbGain: GainNode
  noiseGain: GainNode
  accentGains: Array<{ gain: GainNode; baseGain: number }>
  harmonicLayers: Array<{
    gain: GainNode
    lfoDepth: GainNode
    key: 'triangleLayer' | 'sawLayer' | 'squareLayer'
  }>
  stopped: boolean
}

function positiveModulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus
}

function toneForScaleStep(scaleStep: number): TileTone {
  const wrappedStep = positiveModulo(scaleStep, SCALE_SPAN)
  const degree = positiveModulo(scaleStep, activeScale.intervals.length)
  const octave = Math.floor(scaleStep / activeScale.intervals.length)
  const midi = activeKey.midi + (activeScale.intervals[degree] ?? 0) + octave * 12
  const noteOctave = Math.floor(midi / 12) - 1
  return {
    frequency: 440 * 2 ** ((midi - 69) / 12),
    name: `${activeKey.id === 'd'
      ? activeScale.noteNames[degree] ?? 'D'
      : CHROMATIC_NOTE_NAMES[positiveModulo(midi, 12)] ?? 'C'}${noteOctave}`,
    paletteIndex: wrappedStep,
    scaleStep,
  }
}

export function activeSoundScale(): SoundScale {
  return activeScale
}

export function setActiveSoundScale(id: ScaleId): SoundScale {
  const nextScale = SOUND_SCALES.find((scale) => scale.id === id)
  if (nextScale) activeScale = nextScale
  return activeScale
}

export function activeSoundKey(): (typeof SOUND_KEYS)[number] {
  return activeKey
}

export function setActiveSoundKey(id: KeyId): (typeof SOUND_KEYS)[number] {
  const nextKey = SOUND_KEYS.find((key) => key.id === id)
  if (nextKey) activeKey = nextKey
  return activeKey
}

export function tileToneAt(row: number, column: number): TileTone {
  // Horizontal movement makes a melody; vertical movement advances by a diatonic third.
  return toneForScaleStep(positiveModulo(column + row * 2, SCALE_SPAN))
}

/**
 * The large cube is a movable harmony source. Its tile selects the chord root
 * from the current sound field, then this keeps the dub voice in a low register.
 */
export function dubChordRootAt(row: number, column: number): TileTone {
  return dubChordTonesAt(row, column)[0]!
}

export function dubChordTonesAt(row: number, column: number): TileTone[] {
  const rootStep = tileToneAt(row, column).scaleStep + DUB_ROOT_OCTAVE_OFFSET
  return DUB_CHORD_STEPS.map((chordStep) => toneForScaleStep(rootStep + chordStep))
}

/** A compact display name for the movable harmony voiced by a large cube. */
export function dubChordNameAt(row: number, column: number): string {
  const tones = dubChordTonesAt(row, column)
  const root = tones[0]
  if (!root) return 'harmony'

  const intervals = tones.slice(1).map((tone) => positiveModulo(
    Math.round(12 * Math.log2(tone.frequency / root.frequency)),
    12,
  ))
  const hasMinorThird = intervals.includes(3)
  const hasMajorThird = intervals.includes(4)
  const hasMinorSeventh = intervals.includes(10)
  const hasMajorSeventh = intervals.includes(11)
  const hasSixth = intervals.includes(9)

  if (hasMajorThird && hasMajorSeventh) return `${root.name.slice(0, -1)}maj9`
  if (hasMajorThird && hasMinorSeventh) return `${root.name.slice(0, -1)}9`
  if (hasMinorThird && hasMinorSeventh) return `${root.name.slice(0, -1)}m9`
  if (hasMinorThird && hasMajorSeventh) return `${root.name.slice(0, -1)}m(maj9)`
  if (hasMajorThird && hasSixth) return `${root.name.slice(0, -1)}6/9`
  return `${root.name.slice(0, -1)} harmony`
}

export function stackArpeggioToneAt(row: number, column: number, level: number): TileTone {
  return toneForScaleStep(tileToneAt(row, column).scaleStep + stackArpeggioOffsetForLevel(level))
}

export function stackArpeggioOffsetForLevel(level: number): number {
  const scaleLength = activeScale.intervals.length
  // The existing every-other-degree motion is already effective on pentatonic collections.
  if (scaleLength === 5) return level * 2

  // Build the scale's tertian chord once, then repeat those stable chord tones
  // in higher octaves instead of continuing into increasingly tense extensions.
  const chordToneCount = Math.ceil(scaleLength / 2)
  const octave = Math.floor(level / chordToneCount)
  const chordTone = positiveModulo(level, chordToneCount)
  return octave * scaleLength + chordTone * 2
}

export type StackArpeggioDirection = 'up' | 'down'

export function stackArpeggioLevelAtIndex(
  startingLevel: number,
  layerCount: number,
  index: number,
  direction: StackArpeggioDirection,
): number {
  const layerIndex = direction === 'down' ? layerCount - 1 - index : index
  return startingLevel + layerIndex
}

function stackArpeggioAccentOffset(): number {
  // Preserve the pentatonic accent that already sounds good; on other scales,
  // double the final selected chord tone at its true octave.
  return activeScale.intervals.length === 5 ? 7 : activeScale.intervals.length
}

export class DivineSoundscape {
  private context: AudioContext | null = null
  private readonly dubDelays = new Map<number, DelayNode>()
  private master: GainNode | null = null
  private dryBus: GainNode | null = null
  private delayInput: DelayNode | null = null
  private reverbInput: ConvolverNode | null = null
  private enabled = true
  private droneStacks: DroneStack[] = []
  private droneTimer: number | null = null
  private dubCubes: DubCube[] = []
  private dubTimer: number | null = null
  private droneVoices = new Set<DroneVoice>()
  private lastDroneStackId: number | null = null
  private lastDubCubeId: number | null = null
  private noiseBuffer: AudioBuffer | null = null
  private characterPosition = DEFAULT_CHARACTER_POSITION
  private character = blendedSoundCharacter(DEFAULT_CHARACTER_POSITION)

  async unlock(): Promise<void> {
    if (!this.enabled) return
    if (!this.context) this.createGraph()
    if (this.context?.state === 'suspended') await this.context.resume()
    if (this.context?.state === 'running') {
      this.ensureDroneCycle()
      this.ensureDubCycle()
    }
  }

  toggle(): boolean {
    this.enabled = !this.enabled
    if (this.enabled) void this.unlock()
    else {
      this.stopDroneCycle()
      this.stopDubCycle()
    }
    if (this.context && this.master) {
      const now = this.context.currentTime
      this.master.gain.cancelScheduledValues(now)
      this.master.gain.setTargetAtTime(this.enabled ? 0.38 : 0.0001, now, 0.04)
    }
    return this.enabled
  }

  setScale(id: ScaleId): SoundScale {
    const scale = setActiveSoundScale(id)
    this.restartDroneCycle(0.55)
    this.restartDubCycle()
    return scale
  }

  setKey(id: KeyId): void {
    setActiveSoundKey(id)
    this.restartDroneCycle(0.55)
    this.restartDubCycle()
  }

  setSoundCharacter(x: number, y: number, settled = false): void {
    const position = {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
    }
    if (position.x === this.characterPosition.x && position.y === this.characterPosition.y) return
    this.characterPosition = position
    this.character = blendedSoundCharacter(position)
    this.updateActiveDroneCharacters()
    // Existing drones now morph live, so releasing the pad should not replace them.
    void settled
  }

  setDroneStacks(stacks: DroneStack[]): void {
    const nextStacks = stacks
      .filter((stack) => stack.height > 1)
      .map((stack) => ({ ...stack }))
    const currentSignature = this.droneStacks
      .map((stack) => `${stack.id}:${stack.row}:${stack.column}:${stack.height}:${stack.colors.join(',')}`)
      .join('|')
    const nextSignature = nextStacks
      .map((stack) => `${stack.id}:${stack.row}:${stack.column}:${stack.height}:${stack.colors.join(',')}`)
      .join('|')
    if (currentSignature === nextSignature) return

    this.droneStacks = nextStacks
    this.restartDroneCycle()
  }

  setDubCubes(cubes: DubCube[]): void {
    const nextCubes = cubes.map((cube) => ({ ...cube }))
    const currentSignature = this.dubCubes
      .map((cube) => `${cube.id}:${cube.row}:${cube.column}:${cube.color}`)
      .join('|')
    const nextSignature = nextCubes
      .map((cube) => `${cube.id}:${cube.row}:${cube.column}:${cube.color}`)
      .join('|')
    if (currentSignature === nextSignature) return
    this.dubCubes = nextCubes
    this.restartDubCycle()
  }

  playPromotion(row: number, column: number, color: FaceId, delaySeconds = 0.08): void {
    void this.withContext((context) => this.playDubChord(
      { id: -1, row, column, color },
      context.currentTime + delaySeconds,
      true,
    ))
  }

  playTapMatch(row: number, column: number, size: number, withImpact: boolean): void {
    void this.withContext(context => {
      if (!this.dryBus) return
      const start = context.currentTime + .008
      const root = tileToneAt(row, column).frequency
      const octave = 2 ** Math.ceil(Math.log2(300 / root))
      const patterns = [[0, 1, 2, 4, 3, 5], [0, 2, 1, 3, 5, 4], [0, 3, 2, 1, 4, 3], [0, 1, 3, 2, 4, 5]]
      const pattern = patterns[Math.floor(Math.random() * patterns.length)]!
      const count = Math.min(size + 1, pattern.length)
      const step = .041 + Math.random() * .012
      for (let i = 0; i < count; i++) {
        const at = start + i * step
        const note = stackArpeggioToneAt(row, column, pattern[i]!).frequency * octave
        const pan = context.createStereoPanner()
        pan.pan.value = Math.max(-.8, Math.min(.8, (column - 2) * .14 + (Math.random() - .5) * .46))
        pan.connect(this.dryBus)
        if (this.reverbInput) pan.connect(this.reverbInput)
        const peak = (withImpact ? .063 : .12) * .82 ** i
        // A short, slightly inharmonic glint above each ringing chord tone.
        const strike = (hz: number, gain: number, decay: number) => {
          const voice = context.createOscillator()
          const envelope = context.createGain()
          voice.frequency.value = hz
          envelope.gain.setValueAtTime(.0001, at)
          envelope.gain.exponentialRampToValueAtTime(gain, at + .003)
          envelope.gain.exponentialRampToValueAtTime(.0001, at + decay)
          voice.connect(envelope).connect(pan)
          voice.start(at)
          voice.stop(at + decay + .01)
        }
        strike(note, peak, i === count - 1 ? .86 : .52)
        strike(note * (2.68 + Math.random() * .08), peak * .26, .105)
      }
    })
  }

  playGlassBreak(row: number, column: number, index: number): void {
    void this.withContext(context => {
      if (!this.dryBus) return
      const start = context.currentTime + .008 + index * .055
      const root = tileToneAt(row, column).frequency
      const pitch = root * 2 ** Math.ceil(Math.log2(640 / root))
      const pan = context.createStereoPanner()
      pan.pan.value = (column - 2.5) * .18
      pan.connect(this.dryBus)
      if (this.reverbInput) pan.connect(this.reverbInput)
      // A sharp, inharmonic strike followed by two quieter, pitched glints.
      const ring = (ratio: number, delay: number, level: number, decay: number) => {
        const at = start + delay
        const voice = context.createOscillator()
        const envelope = context.createGain()
        voice.frequency.value = pitch * ratio
        envelope.gain.setValueAtTime(.0001, at)
        envelope.gain.exponentialRampToValueAtTime(level / (1 + index * .4), at + .003)
        envelope.gain.exponentialRampToValueAtTime(.0001, at + decay)
        voice.connect(envelope).connect(pan)
        voice.start(at)
        voice.stop(at + decay + .01)
      }
      ring(1, 0, .135, .94)
      ring(2.71, 0, .064, .14)
      ring(4.18, .012, .038, .09)
      ring(2, .046, .069, .49)
      ring(1.5, .099, .056, .78)
    })
  }

  playBlitzImpact(row: number, column: number, color: FaceId, shatter = false): void {
    void this.withContext(context => {
      if (!this.dryBus) return
      const time = context.currentTime + 0.008
      const tones = dubChordTonesAt(row, column)


      // Pitch the transient down to a bass octave of the local chord.
      let bass = tones[0]!.frequency
      while (bass > 90) bass /= 2
      while (bass < 45) bass *= 2
      const sub = context.createOscillator()
      const envelope = context.createGain()
      const bassDecay = shatter ? 1.7 : .85
      sub.frequency.setValueAtTime(bass * (shatter ? 4 : 3), time)
      sub.frequency.exponentialRampToValueAtTime(bass, time + .105)
      envelope.gain.setValueAtTime(.0001, time)
      envelope.gain.exponentialRampToValueAtTime(shatter ? .28 : .22, time + (shatter ? .006 : .012))
      envelope.gain.exponentialRampToValueAtTime(.0001, time + bassDecay)
      sub.connect(envelope).connect(this.dryBus)
      sub.start(time)
      sub.stop(time + bassDecay + .01)

      // Stretch the resonance and scatter timing while keeping the crack sharp.
      const stretch = shatter ? 2 : 1
      const bell = (frequency: number, start: number, peak: number, pan: number, duration: number, attack = .018) => {
        const voice = context.createOscillator()
        const gain = context.createGain()
        const stereo = context.createStereoPanner()
        stereo.pan.value = pan
        voice.frequency.value = frequency
        gain.gain.setValueAtTime(.0001, start)
        gain.gain.exponentialRampToValueAtTime(peak, start + attack)
        gain.gain.exponentialRampToValueAtTime(.0001, start + duration * stretch)
        voice.connect(gain).connect(stereo)
        stereo.connect(this.dryBus!)
        if (this.reverbInput) stereo.connect(this.reverbInput)
        voice.start(start)
        voice.stop(start + duration * stretch + .01)
      }
      if (shatter) {
        // A broad, low glass strike with the same fracture modes as ordinary glass.
        const root = tileToneAt(row, column).frequency
        const body = root * 2 ** Math.ceil(Math.log2(260 / root))
        const center = (column - 2.5) * .1
        bell(body / 2, time + .009, .13, 0, .66, .005)
        bell(body, time, .175, center, 1.15, .003)
        bell(body * 2, time, .095, center, .68, .002)
        bell(body * 2.71, time, .09, center - .15, .15, .001)
        bell(body * 4.18, time + .004, .064, center + .15, .11, .001)
        bell(body * 7.13, time + .008, .041, center, .075, .001)

        // Fragments scatter quickly, then thin out into the local chord.
        const delays = [.009, .014, .022, .028, .042, .049, .066, .089, .116, .151, .208, .285]
        delays.forEach((delay, i) => {
          const note = tones[(i + color) % tones.length]!.frequency
          const pitch = note * 2 ** Math.ceil(Math.log2(680 / note))
          const octave = i < 8 && i % 3 !== 0 ? 2 : 1
          const spread = (i % 2 ? 1 : -1) * (.22 + .06 * i)
          const detune = 1 + .006 * Math.sin(i * 5 + color)
          bell(pitch * octave * detune, time + delay * stretch, .06 / (1 + i * .12),
            spread, i < 8 ? .22 + .07 * (i % 4) : 1.25, .002)
        })
        return
      }
      tones.forEach((tone, index) => {
        bell(tone.frequency, time, .095, index % 2 ? .25 : -.25, 2.8)
      })
      for (let i = 0; i < 8; i++) {
        const tone = tones[i % tones.length]!
        const frequency = tone.frequency * (i < tones.length ? 2 : 4)
        bell(frequency, time + .05 + i * .074, .085 - i * .006,
          (i % 2 ? 1 : -1) * (.2 + i * .07), 1.8 + color * .1)
      }
    })
  }

  playDubStab(row: number, column: number, color: FaceId): void {
    void this.withContext((context) => this.playDubChord({ id: -2, row, column, color }, context.currentTime + 0.012, true))
  }

  playMove(
    from: { row: number; column: number },
    to: { row: number; column: number },
    color: FaceId,
  ): void {
    void this.withContext((context) => {
      const now = context.currentTime + 0.015
      this.playTone(tileToneAt(from.row, from.column), now, 0.13, -0.2, color)
      this.playTone(tileToneAt(to.row, to.column), now + 0.14, 0.18, 0.24, color)
    })
  }

  playTopple(
    from: { row: number; column: number },
    destinations: Array<{ row: number; column: number; color: FaceId }>,
    sourceColor: FaceId,
  ): void {
    void this.withContext((context) => {
      const now = context.currentTime + 0.02
      this.playTone(tileToneAt(from.row, from.column), now, 0.16, -0.28, sourceColor)
      destinations.forEach((destination, index) => {
        this.playTone(
          tileToneAt(destination.row, destination.column),
          now + 0.3 + index * 0.105,
          0.16,
          index % 2 === 0 ? 0.3 : -0.05,
          destination.color,
        )
      })
    })
  }

  playStackArpeggio(
    row: number,
    column: number,
    startingLevel: number,
    layerCount: number,
    colors: FaceId[],
    direction: StackArpeggioDirection = 'up',
    anchorColor?: FaceId,
  ): void {
    void this.withContext((context) => {
      // A normal merge has an anchor note immediately, then its first incoming
      // layer follows one beat later. Promotion keeps its longer visual lead-in.
      const startTime = context.currentTime + (anchorColor === undefined ? 0.43 : 0.145)
      // The current stack's top layer is shown immediately, before incoming
      // layers start travelling. Sound it here so the visual and audible
      // arpeggios begin on the same anchor rather than seeming to skip a note.
      if (anchorColor !== undefined && startingLevel > 0) {
        this.playTone(
          stackArpeggioToneAt(row, column, startingLevel - 1),
          context.currentTime + 0.015,
          0.13,
          -0.28,
          anchorColor,
        )
      }
      for (let index = 0; index < layerCount; index += 1) {
        const level = stackArpeggioLevelAtIndex(startingLevel, layerCount, index, direction)
        const layerIndex = level - startingLevel
        const arpeggioTone = stackArpeggioToneAt(row, column, level)
        const isFinalNote = index === layerCount - 1
        const color = colors[layerIndex] ?? 0
        this.playTone(
          arpeggioTone,
          startTime + index * 0.13,
          isFinalNote ? 0.18 : 0.115,
          index % 2 === 0 ? -0.28 : 0.34,
          color,
        )
        if (isFinalNote) {
          const accentOffset = direction === 'down'
            ? -activeScale.intervals.length
            : stackArpeggioAccentOffset()
          this.playTone(
            toneForScaleStep(arpeggioTone.scaleStep + accentOffset),
            startTime + index * 0.13 + 0.025,
            0.065,
            0.08,
            color,
          )
        }
      }
    })
  }

  playRise(row: number, column: number, color: FaceId): void {
    void this.withContext((context) => {
      const tone = tileToneAt(row, column)
      this.playTone(toneForScaleStep(tone.scaleStep - 7), context.currentTime + 0.01, 0.075, 0, color)
    })
  }

  dispose(): void {
    this.stopDroneCycle(true)
    this.stopDubCycle()
    if (this.context) void this.context.close()
    this.dubDelays.clear()
    this.context = null
    this.noiseBuffer = null
  }

  private async withContext(action: (context: AudioContext) => void): Promise<void> {
    if (!this.enabled) return
    await this.unlock()
    if (this.context?.state === 'running') action(this.context)
  }

  private createGraph(): void {
    const context = new AudioContext()
    this.context = context

    const master = context.createGain()
    master.gain.value = 0.38

    this.master = master

    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -18
    compressor.knee.value = 18
    compressor.ratio.value = 5
    compressor.attack.value = 0.012
    compressor.release.value = 0.45
    compressor.connect(master)

    const mix = context.createGain()
    // Touch-first devices get the speaker mix. This does not detect headphones.
    if (window.matchMedia('(pointer: coarse)').matches) {
      compressor.threshold.value = -20
      compressor.ratio.value = 6
      compressor.attack.value = .005
      const highpass = context.createBiquadFilter()
      highpass.type = 'highpass'
      highpass.frequency.value = 90
      highpass.Q.value = -3
      const lowMid = context.createBiquadFilter()
      lowMid.type = 'peaking'
      lowMid.frequency.value = 175
      lowMid.Q.value = .95
      lowMid.gain.value = -3
      mix.connect(highpass).connect(lowMid).connect(compressor)

      // Unity below the knee, smoothly bounded at ±0.8 for unexpected peaks.
      const guard = context.createWaveShaper()
      guard.curve = Float32Array.from({ length: 4097 }, (_, i) => {
        const x = i / 2048 - 1
        return Math.abs(x) <= .65 ? x : Math.sign(x) * (.65 + .15 * Math.tanh((Math.abs(x) - .65) / .15))
      })
      master.connect(guard).connect(context.destination)
    } else {
      mix.connect(compressor)
      master.connect(context.destination)
    }

    const dryBus = context.createGain()
    dryBus.gain.value = 0.42
    dryBus.connect(mix)
    this.dryBus = dryBus

    const reverb = context.createConvolver()
    reverb.buffer = this.createImpulse(context, 10, 4.3)
    const reverbGain = context.createGain()
    reverbGain.gain.value = 0.72
    reverb.connect(reverbGain).connect(mix)
    this.reverbInput = reverb

    const delay = context.createDelay(2)
    delay.delayTime.value = 0.565
    const delayFilter = context.createBiquadFilter()
    delayFilter.type = 'lowpass'
    delayFilter.frequency.value = 2100
    delayFilter.Q.value = 0.5
    const feedback = context.createGain()
    feedback.gain.value = 0.76
    const delayGain = context.createGain()
    delayGain.gain.value = 0.5
    delay.connect(delayFilter)
    delayFilter.connect(feedback)
    feedback.connect(delay)
    delayFilter.connect(delayGain).connect(mix)
    delayFilter.connect(reverb)
    this.delayInput = delay

  }

  private ensureDroneCycle(): void {
    if (!this.enabled || this.droneStacks.length === 0 || this.droneTimer !== null) return
    this.droneTimer = window.setTimeout(() => {
      this.droneTimer = null
      this.playNextDrone()
    }, 160)
  }

  private restartDroneCycle(fadeSeconds = 2.8): void {
    if (this.droneTimer !== null) {
      window.clearTimeout(this.droneTimer)
      this.droneTimer = null
    }
    this.fadeDroneVoices(fadeSeconds)
    if (this.context?.state === 'running' && this.enabled && this.droneStacks.length > 0) {
      this.droneTimer = window.setTimeout(() => {
        this.droneTimer = null
        this.playNextDrone()
      }, 180)
    }
  }

  private stopDroneCycle(immediate = false): void {
    if (this.droneTimer !== null) {
      window.clearTimeout(this.droneTimer)
      this.droneTimer = null
    }
    this.fadeDroneVoices(immediate ? 0.03 : 1.8)
  }

  private ensureDubCycle(): void {
    if (!this.enabled || this.dubCubes.length === 0 || this.dubTimer !== null) return
    this.dubTimer = window.setTimeout(() => {
      this.dubTimer = null
      this.playNextDubChord()
    }, 900)
  }

  private restartDubCycle(): void {
    if (this.dubTimer !== null) {
      window.clearTimeout(this.dubTimer)
      this.dubTimer = null
    }
    if (this.context?.state === 'running' && this.enabled && this.dubCubes.length > 0) {
      this.dubTimer = window.setTimeout(() => {
        this.dubTimer = null
        this.playNextDubChord()
      }, 760)
    }
  }

  private stopDubCycle(): void {
    if (this.dubTimer !== null) {
      window.clearTimeout(this.dubTimer)
      this.dubTimer = null
    }
  }

  private playNextDubChord(): void {
    const context = this.context
    if (!context || context.state !== 'running' || !this.enabled || this.dubCubes.length === 0) return
    const alternatives = this.dubCubes.filter((cube) => cube.id !== this.lastDubCubeId)
    const choices = alternatives.length > 0 ? alternatives : this.dubCubes
    const cube = choices[Math.floor(Math.random() * choices.length)]
    if (!cube) return
    this.lastDubCubeId = cube.id
    this.playDubChord(cube, context.currentTime + 0.05)
    const nextDelay = 5.8 + Math.random() * 5.2
    this.dubTimer = window.setTimeout(() => {
      this.dubTimer = null
      this.playNextDubChord()
    }, nextDelay * 1000)
  }

  /** A warm filtered chord stab kept separate from the gentler stack drones. */
  private playDubChord(cube: DubCube, time: number, accented = false): void {
    const context = this.context
    if (!context || !this.dryBus || !this.reverbInput) return
    const duration = accented ? 2.55 : 3.45 + Math.random() * 0.65
    const chordTones = dubChordTonesAt(cube.row, cube.column)
    const output = context.createGain()
    const peak = accented ? 0.62 : 0.48
    output.gain.setValueAtTime(0.0001, time)
    output.gain.exponentialRampToValueAtTime(peak, time + 0.012)
    output.gain.exponentialRampToValueAtTime(peak * 0.76, time + 0.09)
    output.gain.exponentialRampToValueAtTime(peak * 0.22, time + 0.68)
    output.gain.exponentialRampToValueAtTime(peak * 0.065, time + duration * 0.78)
    output.gain.exponentialRampToValueAtTime(0.0001, time + duration)

    const drive = context.createGain()
    drive.gain.value = 1.46
    const saturation = context.createWaveShaper()
    saturation.curve = this.createSoftClipCurve(1.65)
    saturation.oversample = '2x'
    output.connect(drive).connect(saturation)

    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    const cutoff = 1050 + Math.random() * 650
    const closedCutoff = 280 + Math.random() * 110
    filter.frequency.setValueAtTime(cutoff * 0.32, time)
    filter.frequency.exponentialRampToValueAtTime(cutoff, time + 0.035)
    filter.frequency.exponentialRampToValueAtTime(closedCutoff, time + 1.05)
    filter.frequency.setValueAtTime(closedCutoff, time + duration)
    filter.Q.value = 3.6 + Math.random() * 1.6

    // A very short modulated parallel delay adds ensemble depth without
    // changing the chord's tuning or introducing a separately audible echo.
    const chorusDelay = context.createDelay(0.05)
    chorusDelay.delayTime.value = 0.017
    const chorusLfo = context.createOscillator()
    chorusLfo.type = 'sine'
    chorusLfo.frequency.value = 0.24 + Math.random() * 0.08
    const chorusDepth = context.createGain()
    chorusDepth.gain.value = 0.0026
    const chorusMix = context.createGain()
    chorusMix.gain.value = 0.21
    chorusLfo.connect(chorusDepth).connect(chorusDelay.delayTime)
    saturation.connect(filter)
    saturation.connect(chorusDelay).connect(chorusMix).connect(filter)

    const highpass = context.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 70
    highpass.Q.value = 0.7
    const bodyResonator = context.createBiquadFilter()
    bodyResonator.type = 'peaking'
    bodyResonator.frequency.value = 620 + Math.random() * 180
    bodyResonator.Q.value = 0.9
    bodyResonator.gain.value = 2.8
    filter.connect(bodyResonator).connect(highpass)

    const dry = context.createGain()
    dry.gain.value = 0.9
    highpass.connect(dry).connect(this.dryBus)
    const reverb = context.createGain()
    reverb.gain.value = 0.47
    highpass.connect(reverb).connect(this.reverbInput)

    // Share one feedback loop per rhythmic subdivision and accent type.
    // Keep the returns independent of the lifetime of any individual chord.
    const subdivision = Math.floor(Math.random() * 3)
    const key = subdivision + (accented ? 3 : 0)
    let delay = this.dubDelays.get(key)
    if (!delay) {
      delay = context.createDelay(1.5)
      delay.delayTime.value = .375 + subdivision * .125
      const delayFilter = context.createBiquadFilter()
      delayFilter.type = 'lowpass'
      delayFilter.frequency.value = 850 + Math.random() * 340
      const feedback = context.createGain()
      feedback.gain.value = accented ? .64 : .6
      const delayGain = context.createGain()
      delayGain.gain.value = .58
      const wash = context.createGain()
      wash.gain.value = .47
      delay.connect(delayFilter)
      delayFilter.connect(feedback).connect(delay)
      delayFilter.connect(delayGain).connect(this.dryBus)
      delayFilter.connect(wash).connect(this.reverbInput)
      this.dubDelays.set(key, delay)
    }
    highpass.connect(delay)

    const drift = context.createOscillator()
    drift.type = 'sine'
    drift.frequency.value = 0.045 + Math.random() * 0.045
    const driftDepth = context.createGain()
    driftDepth.gain.value = 1.3
    drift.connect(driftDepth)
    const sources: Array<OscillatorNode | AudioBufferSourceNode> = [drift, chorusLfo]
    const totalVoiceWeight = DUB_VOICE_WEIGHTS.reduce((sum, weight) => sum + weight, 0)
    chordTones.forEach((tone, index) => {
      const weight = (DUB_VOICE_WEIGHTS[index] ?? 0.5) / totalVoiceWeight
      const mainGain = context.createGain()
      mainGain.gain.value = 0.225 * weight
      const mainPanner = context.createStereoPanner()
      mainPanner.pan.value = (index - 2) * 0.1
      const oscillator = context.createOscillator()
      oscillator.type = index === 0 ? 'triangle' : 'sawtooth'
      oscillator.frequency.value = tone.frequency
      driftDepth.connect(oscillator.detune)
      oscillator.connect(mainGain).connect(mainPanner).connect(output)

      const textureGain = context.createGain()
      textureGain.gain.value = 0.11 * weight
      const texturePanner = context.createStereoPanner()
      texturePanner.pan.value = -(index - 2) * 0.115
      const textureOscillator = context.createOscillator()
      textureOscillator.type = index === 0 ? 'sine' : 'triangle'
      textureOscillator.frequency.value = tone.frequency
      textureOscillator.detune.value = index % 2 === 0 ? -4.2 : 4.2
      driftDepth.connect(textureOscillator.detune)
      textureOscillator.connect(textureGain).connect(texturePanner).connect(output)
      sources.push(oscillator, textureOscillator)
    })

    // A short filtered transient gives the stab texture without masking its pitch.
    if (!this.noiseBuffer) this.noiseBuffer = this.createPadNoise(context)
    const noise = context.createBufferSource()
    noise.buffer = this.noiseBuffer
    noise.loop = true
    const noiseFilter = context.createBiquadFilter()
    noiseFilter.type = 'bandpass'
    noiseFilter.frequency.value = 980 + Math.random() * 420
    noiseFilter.Q.value = 0.8
    const noiseGain = context.createGain()
    noiseGain.gain.value = accented ? 0.065 : 0.05
    noise.connect(noiseFilter).connect(noiseGain).connect(output)

    drift.start(time)
    drift.stop(time + duration + 0.2)
    for (const source of sources.slice(1)) {
      source.start(time)
      source.stop(time + duration + 0.24)
    }
    noise.start(time)
    noise.stop(time + 0.9)
  }

  private playNextDrone(): void {
    const context = this.context
    if (!context || context.state !== 'running' || !this.enabled || this.droneStacks.length === 0) {
      return
    }

    const alternatives = this.droneStacks.filter((stack) => stack.id !== this.lastDroneStackId)
    const choices = alternatives.length > 0 ? alternatives : this.droneStacks
    const stack = choices[Math.floor(Math.random() * choices.length)]
    if (!stack) return

    this.lastDroneStackId = stack.id
    this.playDroneChord(stack)
    const nextDelay = 8.5 + Math.random() * 5.5
    this.droneTimer = window.setTimeout(() => {
      this.droneTimer = null
      this.playNextDrone()
    }, nextDelay * 1000)
  }

  private playDroneChord(stack: DroneStack): void {
    const context = this.context
    if (!context || !this.dryBus || !this.reverbInput) return

    const now = context.currentTime + 0.04
    const character = this.character
    const duration = (17 + Math.random() * 6) * character.droneLength
    const baseStep = tileToneAt(stack.row, stack.column).scaleStep - 7
    const voiceOutput = context.createGain()
    // Drones should read as an audible harmonic bed, not only as reverb residue.
    const peak = 0.18 * character.droneLevel
    voiceOutput.gain.setValueAtTime(0.0001, now)
    voiceOutput.gain.exponentialRampToValueAtTime(peak, now + 1.8)
    voiceOutput.gain.setValueAtTime(peak, now + duration - 5.5)
    voiceOutput.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    const filterFrequencyBase = 1450 + Math.random() * 260
    const filterBase = filterFrequencyBase * character.droneBrightness
    filter.frequency.value = filterBase
    filter.Q.value = character.resonance
    // AudioParam inputs add to automation. Multiply breathing by the envelope
    // and use a separate release so neither can reopen a fading voice.
    const breath = context.createGain()
    const release = context.createGain()
    voiceOutput.connect(breath).connect(release).connect(filter)

    const resonatorFrequencyBase = filterFrequencyBase * 0.55
    const resonator = context.createBiquadFilter()
    resonator.type = 'peaking'
    resonator.frequency.value = resonatorFrequencyBase * character.droneBrightness
    resonator.Q.value = Math.max(0.8, character.resonance * 0.65)
    resonator.gain.value = character.resonanceBoost
    filter.connect(resonator)

    // Taller stacks breathe more deeply without changing their pitch.
    const stackBreathBase = Math.min(0.48, 0.11 + Math.max(0, stack.height - 2) * 0.075)

    const dryGain = context.createGain()
    dryGain.gain.value = 0.72 + character.dry * 0.18
    resonator.connect(dryGain).connect(this.dryBus)
    const reverbWash = context.createGain()
    const reverbBase = 1.05 * character.reverb
    reverbWash.gain.value = reverbBase
    resonator.connect(reverbWash).connect(this.reverbInput)

    const lfo = context.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = character.filterLfoRate
    const lfoDepth = context.createGain()
    const lfoDepthBase = 520 + Math.random() * 240
    lfoDepth.gain.value = lfoDepthBase * character.filterLfoDepth * (1 + stackBreathBase * 1.5)
    lfo.connect(lfoDepth).connect(filter.frequency)
    const resonatorLfoDepth = context.createGain()
    resonatorLfoDepth.gain.value = resonator.frequency.value * character.filterLfoDepth * 0.35
    lfo.connect(resonatorLfoDepth).connect(resonator.frequency)
    const breathReverbDepth = context.createGain()
    breathReverbDepth.gain.value = reverbBase * stackBreathBase * character.filterLfoDepth * 0.48
    lfo.connect(breathReverbDepth).connect(reverbWash.gain)
    const voiceBreathDepth = context.createGain()
    voiceBreathDepth.gain.value = 0.05 + character.filterLfoDepth * 0.12
    lfo.connect(voiceBreathDepth).connect(breath.gain)

    const sources: Array<OscillatorNode | AudioBufferSourceNode> = []
    const accentGains: Array<{ gain: GainNode; baseGain: number }> = []
    const harmonicLayers: DroneVoice['harmonicLayers'] = []
    const pitchDrift = context.createOscillator()
    pitchDrift.type = 'sine'
    pitchDrift.frequency.value = 0.075 + Math.random() * 0.055
    const pitchDriftDepth = context.createGain()
    pitchDriftDepth.gain.value = 3.2 * character.droneMotion
    pitchDrift.connect(pitchDriftDepth)
    for (let level = 0; level < stack.height; level += 1) {
      const timbre = CUBE_TIMBRES[stack.colors[level] ?? 0]
      const tone = toneForScaleStep(baseStep + level * 2)
      let padFrequency = tone.frequency
      while (padFrequency > 880) padFrequency /= 2
      while (padFrequency < 73) padFrequency *= 2
      const layerGain = context.createGain()
      layerGain.gain.value = 0.78 / Math.sqrt(stack.height)
      const panner = context.createStereoPanner()
      panner.pan.value = stack.height === 1
        ? 0
        : -0.58 + (level / Math.max(1, stack.height - 1)) * 1.16
      layerGain.connect(panner).connect(voiceOutput)

      const warm = context.createOscillator()
      warm.type = timbre.droneFundamental
      warm.frequency.value = padFrequency
      warm.detune.value = timbre.detune * character.detune - Math.random() * 3
      pitchDriftDepth.connect(warm.detune)
      warm.connect(layerGain)

      const airGain = context.createGain()
      airGain.gain.value = timbre.droneAccentGain * character.accent
      const air = context.createOscillator()
      air.type = timbre.droneAccent
      air.frequency.value = padFrequency * timbre.droneAccentRatio
      air.detune.value = -timbre.detune * character.detune + Math.random() * 4
      pitchDriftDepth.connect(air.detune)
      air.connect(airGain).connect(layerGain)
      accentGains.push({ gain: airGain, baseGain: timbre.droneAccentGain })

      const addHarmonicLayer = (
        type: OscillatorType,
        key: 'triangleLayer' | 'sawLayer' | 'squareLayer',
        detune: number,
      ): OscillatorNode => {
        const gain = context.createGain()
        gain.gain.value = character[key]
        const layerLfoDepth = context.createGain()
        layerLfoDepth.gain.value = character[key] * character.layerLfoDepth * 0.72
        lfo.connect(layerLfoDepth).connect(gain.gain)
        const oscillator = context.createOscillator()
        oscillator.type = type
        oscillator.frequency.value = padFrequency
        oscillator.detune.value = detune
        oscillator.connect(gain).connect(layerGain)
        harmonicLayers.push({ gain, lfoDepth: layerLfoDepth, key })
        return oscillator
      }
      const triangle = addHarmonicLayer('triangle', 'triangleLayer', 1.5)
      const saw = addHarmonicLayer('sawtooth', 'sawLayer', -1.5)
      const square = addHarmonicLayer('square', 'squareLayer', 0)

      sources.push(warm, air, triangle, saw, square)
    }

    if (!this.noiseBuffer) this.noiseBuffer = this.createPadNoise(context)
    const noiseGain = context.createGain()
    noiseGain.gain.value = 0.16 * character.droneNoise
    const noise = context.createBufferSource()
    noise.buffer = this.noiseBuffer
    noise.loop = true
    noise.connect(noiseGain).connect(voiceOutput)
    sources.push(noise, pitchDrift)

    const voice: DroneVoice = {
      output: release,
      sources,
      lfo,
      filter,
      filterFrequencyBase,
      resonator,
      resonatorFrequencyBase,
      resonatorLfoDepth,
      filterLfoDepth: lfoDepth,
      reverbBreathDepth: breathReverbDepth,
      voiceBreathDepth,
      lfoDepthBase,
      stackBreathBase,
      dryGain,
      reverbGain: reverbWash,
      noiseGain,
      accentGains,
      harmonicLayers,
      stopped: false,
    }
    this.droneVoices.add(voice)
    lfo.addEventListener('ended', () => this.droneVoices.delete(voice), { once: true })
    lfo.start(now)
    lfo.stop(now + duration + 0.2)
    for (const source of sources) {
      source.start(now)
      source.stop(now + duration + 0.2)
    }
  }

  private fadeDroneVoices(seconds: number): void {
    const context = this.context
    if (!context) return
    const now = context.currentTime
    for (const voice of this.droneVoices) {
      if (voice.stopped) continue
      voice.stopped = true
      const stopTime = now + seconds + 0.12
      voice.output.gain.setTargetAtTime(0, now, seconds / 5)
      voice.output.gain.setValueAtTime(Math.exp(-5), now + seconds)
      voice.output.gain.linearRampToValueAtTime(0, stopTime - .01)
      for (const source of voice.sources) source.stop(stopTime)
      voice.lfo.stop(stopTime)
    }
  }

  private updateActiveDroneCharacters(): void {
    const context = this.context
    if (!context) return
    const now = context.currentTime
    for (const voice of this.droneVoices) {
      if (voice.stopped) continue
      voice.filter.frequency.setTargetAtTime(
        voice.filterFrequencyBase * this.character.droneBrightness,
        now,
        0.12,
      )
      voice.filter.Q.setTargetAtTime(this.character.resonance, now, 0.12)
      voice.resonator.frequency.setTargetAtTime(
        voice.resonatorFrequencyBase * this.character.droneBrightness,
        now,
        0.12,
      )
      voice.resonator.Q.setTargetAtTime(Math.max(0.8, this.character.resonance * 0.65), now, 0.12)
      voice.resonator.gain.setTargetAtTime(this.character.resonanceBoost, now, 0.12)
      voice.resonatorLfoDepth.gain.setTargetAtTime(
        voice.resonatorFrequencyBase * this.character.droneBrightness
          * this.character.filterLfoDepth * 0.35,
        now,
        0.16,
      )
      voice.lfo.frequency.setTargetAtTime(
        this.character.filterLfoRate,
        now,
        0.16,
      )
      voice.filterLfoDepth.gain.setTargetAtTime(
        voice.lfoDepthBase * this.character.filterLfoDepth * (1 + voice.stackBreathBase * 1.5),
        now,
        0.16,
      )
      voice.dryGain.gain.setTargetAtTime(0.72 + this.character.dry * 0.18, now, 0.12)
      voice.reverbGain.gain.setTargetAtTime(1.05 * this.character.reverb, now, 0.12)
      voice.reverbBreathDepth.gain.setTargetAtTime(
        1.05 * this.character.reverb * voice.stackBreathBase * this.character.filterLfoDepth * 0.48,
        now,
        0.16,
      )
      voice.voiceBreathDepth.gain.setTargetAtTime(
        0.05 + this.character.filterLfoDepth * 0.12,
        now,
        0.16,
      )
      voice.noiseGain.gain.setTargetAtTime(0.16 * this.character.droneNoise, now, 0.16)
      for (const accent of voice.accentGains) {
        accent.gain.gain.setTargetAtTime(accent.baseGain * this.character.accent, now, 0.12)
      }
      for (const layer of voice.harmonicLayers) {
        const level = this.character[layer.key]
        layer.gain.gain.setTargetAtTime(level, now, 0.12)
        layer.lfoDepth.gain.setTargetAtTime(
          level * this.character.layerLfoDepth * 0.72,
          now,
          0.16,
        )
      }
    }
  }

  private createPadNoise(context: AudioContext): AudioBuffer {
    const length = context.sampleRate * 2
    const buffer = context.createBuffer(1, length, context.sampleRate)
    const data = buffer.getChannelData(0)
    let previous = 0
    for (let index = 0; index < length; index += 1) {
      const white = Math.random() * 2 - 1
      previous = previous * 0.985 + white * 0.15
      data[index] = previous * 0.32
    }
    return buffer
  }

  private createSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
    const curve: Float32Array<ArrayBuffer> = new Float32Array(512)
    const normalization = Math.tanh(amount)
    for (let index = 0; index < curve.length; index += 1) {
      const input = index / (curve.length - 1) * 2 - 1
      curve[index] = Math.tanh(input * amount) / normalization
    }
    return curve
  }

  private createImpulse(context: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.floor(context.sampleRate * seconds)
    const impulse = context.createBuffer(2, length, context.sampleRate)
    for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
      const data = impulse.getChannelData(channel)
      for (let index = 0; index < length; index += 1) {
        const envelope = (1 - index / length) ** decay
        data[index] = (Math.random() * 2 - 1) * envelope
      }
    }
    return impulse
  }

  private playTone(
    tone: TileTone,
    time: number,
    velocity: number,
    pan: number,
    color: FaceId,
  ): void {
    const context = this.context
    if (!context || !this.dryBus || !this.reverbInput || !this.delayInput) return
    const timbre = CUBE_TIMBRES[color]
    const character = this.character

    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0.0001, time)
    envelope.gain.exponentialRampToValueAtTime(
      velocity * character.transientLevel,
      time + timbre.attack * character.attack,
    )
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 2.7)

    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(timbre.filterPeak * character.brightness, time)
    filter.frequency.exponentialRampToValueAtTime(
      timbre.filterFloor * character.brightness,
      time + 2.4,
    )
    filter.Q.value = character.resonance

    const resonator = context.createBiquadFilter()
    resonator.type = 'peaking'
    resonator.frequency.setValueAtTime(tone.frequency * 2, time)
    resonator.Q.value = Math.max(0.8, character.resonance * 0.65)
    resonator.gain.value = character.resonanceBoost

    const panner = context.createStereoPanner()
    panner.pan.value = Math.max(-0.8, Math.min(0.8, pan))
    envelope.connect(filter).connect(resonator).connect(panner)
    const drySend = context.createGain()
    drySend.gain.value = character.dry
    panner.connect(drySend).connect(this.dryBus)
    const reverbSend = context.createGain()
    reverbSend.gain.value = character.reverb
    const delaySend = context.createGain()
    delaySend.gain.value = character.delay
    panner.connect(reverbSend).connect(this.reverbInput)
    panner.connect(delaySend).connect(this.delayInput)

    const fundamental = context.createOscillator()
    fundamental.type = timbre.transientFundamental
    fundamental.frequency.setValueAtTime(tone.frequency, time)
    fundamental.connect(envelope)

    const shimmerGain = context.createGain()
    shimmerGain.gain.value = timbre.accentGain * character.accent
    const shimmer = context.createOscillator()
    shimmer.type = timbre.transientAccent
    shimmer.frequency.setValueAtTime(tone.frequency * timbre.accentRatio, time)
    shimmer.detune.value = -timbre.detune * character.detune
    shimmer.connect(shimmerGain).connect(envelope)

    const subGain = context.createGain()
    subGain.gain.value = character.subGain
    const sub = context.createOscillator()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(tone.frequency * 0.5, time)
    sub.detune.value = timbre.detune * character.detune * 0.35
    sub.connect(subGain).connect(envelope)

    const airGain = context.createGain()
    airGain.gain.value = character.airGain
    const air = context.createOscillator()
    air.type = 'sine'
    air.frequency.setValueAtTime(tone.frequency * 3, time)
    air.detune.value = -timbre.detune * character.detune * 0.35
    air.connect(airGain).connect(envelope)

    const triangleGain = context.createGain()
    triangleGain.gain.value = character.triangleLayer
    const triangle = context.createOscillator()
    triangle.type = 'triangle'
    triangle.frequency.setValueAtTime(tone.frequency, time)
    triangle.detune.value = 1.5
    triangle.connect(triangleGain).connect(envelope)

    const sawGain = context.createGain()
    sawGain.gain.value = character.sawLayer
    const saw = context.createOscillator()
    saw.type = 'sawtooth'
    saw.frequency.setValueAtTime(tone.frequency, time)
    saw.detune.value = -1.5
    saw.connect(sawGain).connect(envelope)

    const squareGain = context.createGain()
    squareGain.gain.value = character.squareLayer
    const square = context.createOscillator()
    square.type = 'square'
    square.frequency.setValueAtTime(tone.frequency, time)
    square.connect(squareGain).connect(envelope)

    if (!this.noiseBuffer) this.noiseBuffer = this.createPadNoise(context)
    const texture = context.createBufferSource()
    texture.buffer = this.noiseBuffer
    texture.loop = true
    const textureFilter = context.createBiquadFilter()
    textureFilter.type = 'bandpass'
    textureFilter.frequency.value = 700 + character.brightness * 1250
    textureFilter.Q.value = 0.6 + character.resonance * 0.45
    const textureGain = context.createGain()
    textureGain.gain.value = character.texture
    texture.connect(textureFilter).connect(textureGain).connect(envelope)

    fundamental.start(time)
    shimmer.start(time)
    sub.start(time)
    air.start(time)
    triangle.start(time)
    saw.start(time)
    square.start(time)
    texture.start(time)
    fundamental.stop(time + 2.8)
    shimmer.stop(time + 2.8)
    sub.stop(time + 2.8)
    air.stop(time + 2.8)
    triangle.stop(time + 2.8)
    saw.stop(time + 2.8)
    square.stop(time + 2.8)
    texture.stop(time + 0.42)
  }
}
