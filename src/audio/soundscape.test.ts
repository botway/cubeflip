import { describe, expect, it, beforeEach } from 'vitest'
import {
  SOUND_SCALES,
  dubChordNameAt,
  dubChordRootAt,
  dubChordTonesAt,
  setActiveSoundKey,
  setActiveSoundScale,
  stackArpeggioLevelAtIndex,
  stackArpeggioOffsetForLevel,
  stackArpeggioToneAt,
} from './soundscape'

describe('sound scale catalog', () => {
  it('offers the intended modal, pentatonic, and exotic pitch collections', () => {
    expect(SOUND_SCALES.map((scale) => scale.id)).toEqual([
      'lydian',
      'major',
      'aeolian',
      'dorian',
      'major-pentatonic',
      'minor-pentatonic',
      'mixolydian',
      'hirajoshi',
      'yaman',
    ])
  })

  it('uses the common Hirajōshi 1–2–♭3–5–♭6 pitch pattern', () => {
    const hirajoshi = SOUND_SCALES.find((scale) => scale.id === 'hirajoshi')

    expect(hirajoshi?.intervals).toEqual([0, 2, 3, 7, 8])
  })

  it('uses the major mode with a lowered seventh for Mixolydian', () => {
    const mixolydian = SOUND_SCALES.find((scale) => scale.id === 'mixolydian')

    expect(mixolydian?.intervals).toEqual([0, 2, 4, 5, 7, 9, 10])
  })
})

describe('dubChordRootAt', () => {
  beforeEach(() => {
    setActiveSoundKey('d')
    setActiveSoundScale('lydian')
  })

  it('selects the dub chord root from the large cube tile', () => {
    expect(dubChordRootAt(0, 0).name).toBe('D2')
    expect(dubChordRootAt(0, 1).name).toBe('E2')
    expect(dubChordRootAt(1, 0).name).toBe('F♯2')
  })

  it('keeps the root tied to the active scale', () => {
    setActiveSoundScale('aeolian')

    expect(dubChordRootAt(1, 1).name).toBe('G2')
  })

  it('transposes the complete sound field when the key changes', () => {
    setActiveSoundKey('c')

    expect(dubChordRootAt(0, 0).name).toBe('C2')
    expect(dubChordTonesAt(0, 0).map((tone) => tone.name)).toEqual(['C2', 'E2', 'G2', 'B2', 'D3'])
  })

  it('uses the original compact five-note dub voicing', () => {
    const tones = dubChordTonesAt(0, 0)

    expect(tones.map((tone) => tone.name)).toEqual(['D2', 'F♯2', 'A2', 'C♯3', 'E3'])
  })

  it('names the current large-cube harmony from its voiced chord tones', () => {
    expect(dubChordNameAt(0, 0)).toBe('Dmaj9')

    setActiveSoundScale('aeolian')
    expect(dubChordNameAt(0, 0)).toBe('Dm9')
  })
})

describe('stack arpeggio voicing', () => {
  it('can reverse the layer order for a descending promotion arpeggio', () => {
    expect(Array.from(
      { length: 8 },
      (_, index) => stackArpeggioLevelAtIndex(0, 8, index, 'down'),
    )).toEqual([7, 6, 5, 4, 3, 2, 1, 0])
  })

  it('cycles stable chord tones by octave on seven-note scales', () => {
    setActiveSoundScale('lydian')

    expect(Array.from({ length: 8 }, (_, level) => stackArpeggioOffsetForLevel(level)))
      .toEqual([0, 2, 4, 6, 7, 9, 11, 13])
  })

  it('preserves the existing every-other-degree pentatonic pattern', () => {
    setActiveSoundScale('major-pentatonic')

    expect(Array.from({ length: 7 }, (_, level) => stackArpeggioOffsetForLevel(level)))
      .toEqual([0, 2, 4, 6, 8, 10, 12])
  })

  it('uses the same note names for visual feedback as the arpeggio voice', () => {
    setActiveSoundScale('lydian')

    expect(Array.from({ length: 4 }, (_, level) => stackArpeggioToneAt(0, 0, level).name))
      .toEqual(['D3', 'F♯3', 'A3', 'C♯4'])
  })
})
