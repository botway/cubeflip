import { Group, Quaternion, Vector3 } from 'three'
import { CUBE_SIZE, FLIP_ANGLE } from './theme'

interface Piece {
  object: Group
  startPosition: Vector3
  startQuaternion: Quaternion
  targetPosition: Vector3
  targetQuaternion: Quaternion
  impact?: { position: Vector3; breakSurface: () => void }
}

// Blend smoothstep into the gravitational curve without losing the impact.
function easeMotion(t: number, gravity: number) {
  const ease = t * t * (3 - 2 * t)
  return gravity + .3025 * (ease - gravity)
}

function fall(elapsed: number, duration: number) {
  const t = duration > 0 ? Math.min(1, elapsed / duration) : 1
  return easeMotion(t, t * t)
}

// Rotate around a common leading edge. The board pitch is wider than a
// cube, so open the small tile gaps gradually as the section unfolds.
export function gravityMotion(pieces: Piece[], onLand?: (position: Vector3, layers: number, drop: number) => void) {
  const first = pieces[0]!
  const forward = first.targetPosition.clone().sub(first.startPosition).setY(0).normalize()
  const axis = new Vector3(0, 1, 0).cross(forward)
  const pivot = first.startPosition.clone().addScaledVector(forward, CUBE_SIZE / 2)
  pivot.y -= CUBE_SIZE / 2
  const rotation = new Quaternion().setFromAxisAngle(axis, FLIP_ANGLE)
  const turn = .255 + .047 * (pieces.length - 1)
  const settleTime = .095
  // Consecutive landings on one tile form a single rigid section.
  const sections: Piece[][] = []
  for (const piece of pieces) {
    const section = sections.at(-1)
    const base = section?.[0]?.targetPosition
    if (section && base && base.x === piece.targetPosition.x && base.z === piece.targetPosition.z) {
      section.push(piece)
    } else sections.push([piece])
  }
  let vertical = 0
  let lift = 0
  const paths = sections.map(section => {
    const piece = section[0]!
    const links = section.map(link => ({
      link, offset: link.startPosition.clone().sub(piece.startPosition),
    }))
    const height = links[links.length - 1]!.offset.y
    const radius = piece.startPosition.clone().sub(pivot)
    radius.y -= vertical
    const end = radius.clone().applyQuaternion(rotation).add(pivot)
    end.y += vertical
    vertical += height
    const gap = piece.targetPosition.clone().sub(end).setY(0)
    const surface = piece.impact?.position ?? piece.targetPosition
    // Carry trailing cubes over the obstacle, then let them fall beyond it.
    lift = Math.max(lift, surface.y - end.y)
    const distance = Math.max(0, end.y + lift - surface.y)
    const dropTime = .17 * Math.sqrt(distance)
    const contact = turn + dropTime
    const fracture = contact + .075
    const landing = piece.impact ? fracture + .17 : contact
    return { piece, links, height, radius, vertical: vertical - height, lift, gap, surface, distance, dropTime, fracture, landing, up: axisOfHeight(piece.targetQuaternion) }
  })
  return {
    duration: Math.max(...paths.map(p => p.landing)) + settleTime,
    update(previous: number, elapsed: number) {
      const t = Math.min(1, elapsed / turn)
      const gravity = t * (.52 + .48 * t)
      // Build torque slowly before rolling over the leading edge.
      const windup = Math.min(1, t / .32)
      const swing = easeMotion(t, gravity) * (.32 + .68 * windup * (2 - windup))
      for (const { piece, links, height, radius, vertical, lift, gap, surface, distance, dropTime, fracture, landing, up } of paths) {
        const { object, impact, targetPosition } = piece
        if (t < 1) {
          rotation.setFromAxisAngle(axis, swing * FLIP_ANGLE)
          object.position.copy(radius).applyQuaternion(rotation).add(pivot)
            .addScaledVector(gap, swing * swing)
          // Start rigid. Raise the hinge only as the leading corner approaches a step.
          const rise = Math.max(0, (swing - .28) / .72)
          object.position.y += vertical + lift * Math.sin(rise * FLIP_ANGLE)
          if (height) {
            // Once the top reaches the wall, the foot catches up under it.
            const room = (targetPosition.dot(forward) - object.position.dot(forward))
            const lean = Math.asin(Math.min(1, Math.max(0, room / (height + CUBE_SIZE / 2))))
            rotation.setFromAxisAngle(axis, Math.min(lean, swing * FLIP_ANGLE))
          }
          for (const { link, offset } of links) {
            if (link !== piece) link.object.position.copy(offset).applyQuaternion(rotation).add(object.position)
            link.object.quaternion.multiplyQuaternions(rotation, link.startQuaternion)
          }
          continue
        }
        object.quaternion.copy(piece.targetQuaternion)
        object.position.copy(surface)
        object.position.y += distance * (1 - fall(elapsed - turn, dropTime))
        if (impact && elapsed >= fracture) {
          if (previous < fracture) impact.breakSurface()
          object.position.lerp(targetPosition, fall(elapsed - fracture, .17))
        }
        const settled = elapsed >= landing
        if (settled && previous < landing) onLand?.(targetPosition, links.length, distance + (impact ? surface.y - targetPosition.y : 0))
        const phase = settled ? Math.min(1, (elapsed - landing) / settleTime) : 0
        // A taller section or longer fall loads the bottom cube more heavily.
        const load = Math.min(.09, .052 + .009 * (links.length - 1) + .014 * distance + (impact ? .012 : 0))
        const compression = elapsed < landing + settleTime ? load * Math.sin(Math.PI * phase) ** 2 : 0
        const lateral = 1 + compression / 2
        object.scale.set(lateral, lateral, lateral)
        // The local up axis may have changed after previous quarter turns.
        object.scale[up] = 1 - compression
        if (settled) object.position.y = targetPosition.y - CUBE_SIZE * compression / 2
        for (const { link, offset } of links) {
          if (link === piece) continue
          link.object.quaternion.copy(link.targetQuaternion)
          link.object.position.copy(offset).add(object.position)
          link.object.position.y -= CUBE_SIZE * compression / 2
        }
      }
    },
  }
}

function axisOfHeight(q: Quaternion): 'x' | 'y' | 'z' {
  const up = new Vector3(0, 1, 0).applyQuaternion(q.clone().invert())
  return Math.abs(up.x) > .5 ? 'x' : Math.abs(up.z) > .5 ? 'z' : 'y'
}
