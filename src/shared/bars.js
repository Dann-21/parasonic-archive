export const BAR_HEIGHT = 40

// Draws levels between 0 and 1 as thin bars around a middle line
export function barsPath(levels) {
  return levels.map((level, i) => {
    const h = 1.5 + level * (BAR_HEIGHT - 2)
    return `M${i + 0.2} ${((BAR_HEIGHT - h) / 2).toFixed(1)}h.6v${h.toFixed(1)}h-.6z`
  }).join('')
}
