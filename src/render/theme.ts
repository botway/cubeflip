export const FACE_STYLES: ReadonlyArray<{ color: string; symbol: string; name: string }> = [
  { color: '#ff5d68', symbol: '●', name: 'coral circle' },
  { color: '#ffb547', symbol: '✹', name: 'amber sunburst' },
  { color: '#3da5ff', symbol: '■', name: 'blue square' },
  { color: '#54d68b', symbol: '◆', name: 'green diamond' },
  { color: '#a77bff', symbol: '✚', name: 'violet cross' },
  { color: '#35d6d0', symbol: '✦', name: 'cyan star' },
]

export const CUBE_SIZE = 0.9
const packed = typeof document !== 'undefined' && ['terrain', 'drill'].includes(document.body?.dataset.mode ?? '')
  && new URLSearchParams(location.search).get('gaps') !== '1'
export const CUBE_SPACING = packed ? CUBE_SIZE : 1.18
export const TILE_SIZE = packed ? CUBE_SIZE - 0.025 : 0.98
export const LAYER_SPACING = packed ? CUBE_SIZE : CUBE_SIZE + 0.035
// Equal X, Y and Z offsets project a diagonal grid step onto one stack level.
export const CAMERA_HEIGHT = packed ? 7.5 : 9
export const FLIP_ANGLE = Math.PI / 2
export const MIN_USER_ZOOM = 0.55
export const MAX_USER_ZOOM = 2.2
