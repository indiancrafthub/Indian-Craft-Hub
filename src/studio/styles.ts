import type { CSSProperties } from 'react'

/** Studio chrome: system sans-serif UI, warm ivory, charcoal and antique gold. */
export const C = { ivory: '#fbf7ee', charcoal: '#292524', gold: '#8a6a2a', goldLight: '#f2e6c9', line: '#e7e5e4', muted: '#78716c' }
export const label: CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, margin: '10px 0 4px', color: C.charcoal }
export const input: CSSProperties = { width: '100%', padding: '6px 8px', border: '1px solid #d6d3d1', borderRadius: 6, fontSize: 13, background: '#fff', fontFamily: 'inherit', boxSizing: 'border-box' }
export const hint: CSSProperties = { fontSize: 11, color: C.muted, margin: '4px 0 0', lineHeight: 1.4 }
export const error: CSSProperties = { fontSize: 12, color: '#9b1c1c', margin: '4px 0 0' }
export const card: CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 10, padding: 10, margin: '10px 0', background: '#fff' }
export const btn: CSSProperties = { border: '1px solid #a8a29e', borderRadius: 6, padding: '4px 10px', background: '#fff', cursor: 'pointer', fontSize: 12, color: C.charcoal, fontFamily: 'inherit' }
export const primary: CSSProperties = { ...btn, background: C.charcoal, color: '#fff', borderColor: C.charcoal }
export const gold: CSSProperties = { ...btn, background: C.gold, color: '#fff', borderColor: C.gold, fontWeight: 600 }
export const tag: CSSProperties = { display: 'inline-flex', alignItems: 'center', background: C.goldLight, color: '#5b4417', borderRadius: 999, padding: '2px 8px', fontSize: 11 }
export const chip = (active: boolean): CSSProperties => ({ ...btn, borderRadius: 999, background: active ? C.charcoal : '#fff', color: active ? '#fff' : C.charcoal, borderColor: active ? C.charcoal : '#d6d3d1' })
