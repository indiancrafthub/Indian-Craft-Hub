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

/** Brand colours for the admin's primary buttons and focus rings. */
export async function BrandStyle() {
  const brand = await getBrand()
  const s = shades((brand.palette ?? DEFAULT_PALETTE).primary)
  const css = `:root{--brand-500:${s[500]};--brand-600:${s[600]};--brand-700:${s[700]}}
.btn--style-primary{background-color:var(--brand-600)!important;color:#fff!important}
.btn--style-primary:hover:not(:disabled){background-color:var(--brand-700)!important}
.nav__link.active,.nav__link:focus-visible{box-shadow:inset 3px 0 0 var(--brand-500)}`
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}
