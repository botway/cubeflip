import type { Piece } from './Drill'

// A solid propagates support upward, and a bond also propagates it sideways
// and downward. Reusing the same traversal for a push catches every rider.
export function moveSlabs(columns: Piece[][], glass: Set<number>, size: number,
  removed: Set<Piece>, push?: number, bondColors = true) {
  const caps = new Set<Piece>()
  const grid = columns.map((column, cell) => {
    const stack: (Piece | undefined)[] = column.map(p =>
      p.gap || removed.has(p) || (p.glass && !glass.has(cell)) ? undefined : p)
    if (glass.has(cell) && !column.some(p => p.glass)) {
      const cap: Piece = { glass:true, color:0 }
      caps.add(cap)
      stack.push(cap)
    }
    return stack
  })
  const moved = new Set<Piece>()
  function propagate() {
    const reached = new Set<Piece>()
    const queue: [number, number][] = []
    function visit(cell: number, level: number, from?: Piece) {
      const p = grid[cell]?.[level]
      if (!p || reached.has(p)) return
      if (from && (from.glass !== p.glass || (!p.glass && (!bondColors || p.color !== from.color)))) return
      reached.add(p)
      queue.push([cell, level])
    }
    if (push !== undefined) visit(push, 0)
    else grid.forEach((_, cell) => visit(cell, 0))
    for (const [cell, level] of queue) {
      const p = grid[cell][level]!
      visit(cell, level + 1)
      visit(cell, level - 1, p)
      if (cell % size) visit(cell - 1, level, p)
      if (cell % size < size - 1) visit(cell + 1, level, p)
      visit(cell - size, level, p)
      visit(cell + size, level, p)
    }
    return reached
  }

  if (push !== undefined) {
    const rising = propagate()
    for (const stack of grid) {
      for (let i = stack.length - 1; i >= 0; i--) {
        const p = stack[i]
        if (!p || !rising.has(p)) continue
        moved.add(p)
        stack[i+1] = p
        stack[i] = undefined
      }
    }
  } else {
    // Drop unsupported components together until all have a path to ground.
    let falling = true
    while (falling) {
      falling = false
      const supported = propagate()
      for (const stack of grid) {
        for (let i = 1; i < stack.length; i++) {
          const p = stack[i]
          if (!p || supported.has(p)) continue
          moved.add(p)
          stack[i-1] = p
          stack[i] = undefined
          falling = true
        }
      }
    }
  }

  const result = grid.map(stack => {
    while (stack.length && !stack.at(-1)) stack.pop()
    if (caps.has(stack.at(-1)!)) stack.pop()
    return stack.map((p): Piece => p ?? {gap:true, color:0})
  })
  return { columns: result, moved: [...moved].filter(p => !p.glass) }
}
