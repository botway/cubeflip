import './output.css'
import type { DivineSoundscape } from './soundscape'

const key = 'cubeflip.output'

export function bindOutput(audio: DivineSoundscape) {
  const select = document.querySelector<HTMLSelectElement>('#output-profile')!
  // Touch input is only a default. The browser may route audio to headphones.
  let speaker = matchMedia('(pointer: coarse)').matches
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'speaker' || saved === 'full') speaker = saved === 'speaker'
  } catch { /* use the device default */ }
  select.value = speaker ? 'speaker' : 'full'
  audio.setSpeakerMode(speaker)
  select.onchange = () => {
    audio.setSpeakerMode(select.value === 'speaker')
    try { localStorage.setItem(key, select.value) } catch { /* session only */ }
  }
}
