import { getBrand } from '@/lib/brand'
import { DEFAULT_PALETTE, shades } from '@/lib/palette'

/** Small mark in the admin nav: the uploaded logo, else the business name's first letter. */
export async function BrandIcon() {
  const brand = await getBrand()
  const p = brand.palette ?? DEFAULT_PALETTE
  if (brand.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={brand.logoUrl} alt={brand.name} style={{ width: 28, height: 28, objectFit: 'contain', borderRadius: 6 }} />
  }
  return (
    <span
      aria-label={brand.name || undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: 8,
        color: '#fff',
        fontWeight: 700,
        background: `linear-gradient(135deg, ${p.primary}, ${p.secondary}, ${p.accent})`,
      }}
    >
      {brand.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Larger logo (admin screens that show the full logo). */
export async function BrandLogo() {
  const brand = await getBrand()
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
      <BrandIcon />
      {brand.name ? <strong style={{ fontSize: 20 }}>{brand.name}</strong> : null}
    </span>
  )
}

/** Brand colours for the admin theme (app/(payload)/custom.scss reads these variables). */
export async function BrandStyle() {
  const brand = await getBrand()
  const pal = brand.palette ?? DEFAULT_PALETTE
  const p = shades(pal.primary)
  const s2 = shades(pal.secondary)
  const a = shades(pal.accent)
  const css = `:root{${[50, 100, 200, 300, 400, 500, 600, 700].map((k) => `--brand-${k}:${p[k]}`).join(';')};--brand2-500:${s2[500]};--brand2-600:${s2[600]};--brand3-500:${a[500]};--brand3-600:${a[600]}}`
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}
