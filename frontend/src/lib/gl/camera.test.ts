import { describe, expect, it } from 'vitest'
import { frameCamera, pixelRay, rayBox, viewProjection, type Insets, type Size, type View } from './camera'
import { project } from './math'
import { RADAR_VIEW } from '../charts/radar'
import { matrixView } from '../charts/matrix'
import { skylineView } from '../charts/skyline'
import { towersView } from '../charts/towers'

const INSET: Insets = { top: 40, right: 60, bottom: 50, left: 80 }
const VIEWS: [string, View][] = [
  ['skyline of 31', skylineView(31)],
  ['skyline of 1', skylineView(1)],
  ['radar', RADAR_VIEW],
  ['towers', towersView(31, 65)],
  ['matrix', matrixView(25, 27)],
]
const SIZES: Size[] = [
  { w: 1440, h: 480 },
  { w: 2560, h: 900 },
  { w: 390, h: 220 },
]

describe('frameCamera', () => {
  it.each(VIEWS)('keeps the whole %s inside the frame, touching it on one axis', (_, view) => {
    for (const size of SIZES) {
      const vp = viewProjection(frameCamera(view, size, INSET), size.w / size.h)
      const points = view.bounds.map((p) => project(vp, p, size.w, size.h)!)
      const [x0, x1] = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))]
      const [y0, y1] = [Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y))]
      const frame = { w: size.w - INSET.left - INSET.right, h: size.h - INSET.top - INSET.bottom }
      expect(x0).toBeGreaterThan(INSET.left - 3)
      expect(x1).toBeLessThan(size.w - INSET.right + 3)
      expect(y0).toBeGreaterThan(INSET.top - 3)
      expect(y1).toBeLessThan(size.h - INSET.bottom + 3)
      expect(Math.max((x1 - x0) / frame.w, (y1 - y0) / frame.h)).toBeGreaterThan(0.97)
    }
  })
})

describe('pixelRay', () => {
  it('hits the block drawn under the pointer, zoomed or not', () => {
    const size = { w: 1440, h: 480 }
    const camera = frameCamera(skylineView(31), size, INSET)
    for (const lens of [{ k: 1, x: 0, y: 0 }, { k: 2, x: 0.3, y: -0.2 }]) {
      const at = project(viewProjection(camera, size.w / size.h, lens), [2, 0.5, 0], size.w, size.h)!
      const ray = pixelRay(camera, size, at.x, at.y, lens)
      expect(rayBox(ray, [1.8, 0, -0.2], [2.2, 1, 0.2])).not.toBeNull()
      expect(rayBox(ray, [4, 0, -0.2], [4.4, 1, 0.2])).toBeNull()
    }
  })
})
