import type { Vector3 } from 'three'
import type { GameView } from '../render/GameView'
import { FACE_STYLES } from '../render/theme'

export function createScoreEffects(view: GameView, getCombo: () => number) {
  const effects = new Map<HTMLElement, Vector3>()
  const motion = matchMedia('(prefers-reduced-motion: reduce)')

  function show(position: Vector3, tone: string, points: number, caption: string) {
    const group = document.createElement('div')
    group.className = 'reward'
    group.setAttribute('aria-hidden', 'true')
    group.style.setProperty('--tone', tone)
    const label = document.createElement('b')
    label.textContent = '+' + points.toLocaleString('en-US')
    if (caption) {
      const badge = document.createElement('span')
      badge.textContent = caption
      label.append(badge)
    }
    group.append(label)
    view.element.append(group)
    effects.set(group, position.clone())

    if (!motion.matches) {
      const count = caption === 'GLASS' ? 6 : points >= 500 ? 18 : 12
      for (let i = 0; i < count; i++) {
        const angle = i * 2 * Math.PI / count
        const reach = 33 + (i * 13 % 29)
        const x = Math.cos(angle) * reach
        const y = Math.sin(angle) * reach * .68
        const spark = document.createElement('i')
        group.append(spark)
        spark.animate([
          { transform: 'scale(0)', opacity: 0 },
          { transform: `translate(${x * .56}px,${y * .6 - 5}px) rotate(45deg)`, opacity: 1, offset: .19 },
          { transform: `translate(${x}px,${y + 14}px) rotate(160deg) scale(0)`, opacity: 0 },
        ], { duration: 540 + i % 4 * 60, fill: 'both' })
      }
    }

    const float = label.animate(motion.matches ? [{ opacity: 1 }, { opacity: 0 }] : [
      { transform: 'translateY(-8px) scale(.5)', opacity: 0 },
      { transform: 'translateY(-32px) scale(1.16)', opacity: 1, offset: .15 },
      { transform: 'translateY(-36px)', opacity: 1, offset: .25 },
      { transform: 'translateY(-49px)', opacity: 1, offset: .72 },
      { transform: 'translateY(-68px) scale(.94)', opacity: 0 },
    ], { duration: 1120, fill: 'both' })
    float.onfinish = () => {
      group.remove()
      effects.delete(group)
    }
  }

  view.setScoreHandler((position, color, points) => {
    const combo = getCombo()
    show(position, FACE_STYLES[color].color, points, combo > 1 ? 'COMBO \u00d7' + combo : '')
  })

  function update() {
    if (!effects.size) return
    const { clientWidth: w, clientHeight: h } = view.element
    const placed: { x: number, y: number }[] = []
    for (const [group, position] of effects) {
      const p = view.project(position)
      const x = Math.max(50, Math.min(w - 50, (1 + p.x) * w / 2))
      let y = Math.max(60, (1 - p.y) * h / 2)
      while (y >= 120 && placed.some(prev => Math.abs(prev.x - x) < 90 && Math.abs(prev.y - y) < 58)) {
        y -= 60
      }
      placed.push({ x, y })
      group.style.transform = `translate3d(${x}px,${y}px,0)`
    }
  }
  return { update, glass: (position: Vector3, points: number) => show(position, '#a4f5ff', points, 'GLASS') }
}
