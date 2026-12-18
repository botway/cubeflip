// Optical sizes on a 256-unit face. Pointed shapes need more reach than a solid square.
export function drawFaceGlyph(ctx: CanvasRenderingContext2D, symbol: string, scale = 1) {
  ctx.save()
  ctx.translate(128, 128)
  ctx.scale(scale, scale)
  ctx.beginPath()
  switch (symbol) {
    case '●':
      ctx.arc(0, 0, 30, 0, Math.PI * 2)
      break
    case '■':
      ctx.rect(-29, -29, 58, 58)
      break
    case '◆':
      ctx.rotate(Math.PI / 4)
      ctx.rect(-29, -29, 58, 58)
      break
    case '✚':
      ctx.rect(-39, -13, 78, 26)
      ctx.rect(-13, -39, 26, 78)
      break
    case '✹':
      for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI / 12
        const radius = i % 2 === 0 ? 45 : 25
        ctx.lineTo(radius * Math.cos(angle), radius * Math.sin(angle))
      }
      break
    case '✦':
      ctx.moveTo(0, -50)
      for (let i = 0; i < 4; i++) {
        ctx.quadraticCurveTo(13, -13, 50, 0)
        ctx.rotate(Math.PI / 2)
      }
      break
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
