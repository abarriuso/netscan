// The theme's colours as literals, for WebGL, SVG attributes and Recharts,
// where CSS variables don't resolve. Keep in step with index.css.
import type { CSSProperties } from 'react'
import { hex } from './gl/math'

export const CYAN = '#2de2e6'
export const AMBER = '#ffc44d'
export const RED = '#ff5c6c'
export const WHITE = '#e8ecf0'
export const GREY = '#8e98a6'
export const SLATE = '#5b6573'

/** The same colours as [r, g, b] in 0..1. */
export const GL = {
  cyan: hex(CYAN),
  amber: hex(AMBER),
  red: hex(RED),
  white: hex(WHITE),
  grey: hex(GREY),
  slate: hex(SLATE),
  /** Floor lines, rings and rulers. */
  line: hex('#93c9d2'),
}

/** Looks shared by every Recharts chart. */
export const CHART = {
  grid: 'rgba(255,255,255,0.06)',
  tick: { fill: GREY, fontSize: 11 },
  tooltip: {
    background: 'rgba(12,14,18,0.96)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 6,
    fontSize: 12,
  } satisfies CSSProperties,
  tooltipLabel: { color: GREY } satisfies CSSProperties,
}
