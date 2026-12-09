import sharp from 'sharp'

import { type HSL, hslToHex, hueGap, type Palette, rgbToHsl } from './palette'

/** Dominant, visually distinct colours of an image (PNG, JPEG, WebP, SVG, GIF…). Null if nothing usable. */
export async function extractPalette(input: Buffer): Promise<Palette | null> {
  const { data } = await sharp(input, { density: 96 }).resize(96, 96, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  // Quantise to 4 bits per channel and weight colourful pixels above greys.
  const bins = new Map<number, { r: number; g: number; b: number; w: number }>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const { s, l } = rgbToHsl(r, g, b)
    if (l > 0.95 || l < 0.05) continue // background white / pure black
    const w = s < 0.18 ? 0.12 : 0.4 + s
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bin = bins.get(key) ?? { r: 0, g: 0, b: 0, w: 0 }
    bin.r += r * w
    bin.g += g * w
    bin.b += b * w
    bin.w += w
    bins.set(key, bin)
  }
  if (!bins.size) return null

  const ranked = [...bins.values()]
    .sort((a, b) => b.w - a.w)
    .map((c) => rgbToHsl(c.r / c.w, c.g / c.w, c.b / c.w))

  const picked: HSL[] = []
  for (const c of ranked) {
    const distinct = picked.every((p) => (c.s > 0.18 && p.s > 0.18 ? hueGap(c.h, p.h) > 28 : Math.abs(c.l - p.l) > 0.25 || Math.abs(c.s - p.s) > 0.3))
    if (distinct) picked.push(c)
    if (picked.length === 3) break
  }
  const primary = picked[0]
  // Too few distinct colours: derive harmonious ones from the main colour.
  const secondary = picked[1] ?? { ...primary, h: (primary.h + 24) % 360 }
  const accent = picked[2] ?? { ...primary, h: (primary.h + 300) % 360 }
  return { primary: hslToHex(primary), secondary: hslToHex(secondary), accent: hslToHex(accent) }
}

