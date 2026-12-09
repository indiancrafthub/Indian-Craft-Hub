/**
 * Brand colours: turn a palette into CSS variables (safe for client and server).
 *
 * The UI is written with Tailwind's orange / rose / fuchsia scales. Tailwind v4 emits those as CSS
 * variables (--color-orange-500 …), so the theme simply redefines them: orange → primary,
 * rose → secondary, fuchsia → accent. With no palette the original (default) colours stay.
 */
export type Palette = { primary: string; secondary: string; accent: string }

export const DEFAULT_PALETTE: Palette = { primary: '#ea580c', secondary: '#e11d48', accent: '#c026d3' }

const HEX = /^#[0-9a-f]{6}$/i
export const isPalette = (p: unknown): p is Palette =>
  Boolean(p && typeof p === 'object' && ['primary', 'secondary', 'accent'].every((k) => HEX.test(String((p as Record<string, unknown>)[k]))))

export type HSL = { h: number; s: number; l: number }

export function rgbToHsl(r: number, g: number, b: number): HSL {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s, l }
}

export function hslToHex({ h, s, l }: HSL): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

const hexToHsl = (hex: string) => rgbToHsl(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))
export const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

const STEPS: Array<[number, number]> = [
  [50, 0.97],
  [100, 0.93],
  [200, 0.86],
  [300, 0.76],
  [400, 0.65],
  [500, 0.55],
  [600, 0.47],
  [700, 0.39],
  [800, 0.32],
  [900, 0.26],
  [950, 0.16],
]

/** 50…950 shades from one colour, keeping its hue. Greys stay grey. */
export function shades(hex: string): Record<number, string> {
  const { h, s } = hexToHsl(hex)
  const sat = s < 0.12 ? s : Math.min(0.92, Math.max(0.45, s))
  return Object.fromEntries(STEPS.map(([step, l]) => [step, hslToHex({ h, s: step <= 100 ? sat * 0.9 : sat, l })]))
}

/** CSS that re-points Tailwind's orange/rose/fuchsia scales at the brand palette. */
export function themeCss(p: Palette | null): string {
  if (!p || !isPalette(p)) return ''
  const map: Array<[string, string]> = [
    ['orange', p.primary],
    ['rose', p.secondary],
    ['fuchsia', p.accent],
  ]
  const vars = map.flatMap(([name, hex]) => Object.entries(shades(hex)).map(([step, c]) => `--color-${name}-${step}:${c}`))
  return `:root{${vars.join(';')}}`
}
