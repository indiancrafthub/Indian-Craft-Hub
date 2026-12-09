'use client'

import { createContext, useContext } from 'react'

export type ClientBrand = { name: string; tagline: string; logoUrl: string | null; logoHeight?: number }

const BrandContext = createContext<ClientBrand>({ name: '', tagline: '', logoUrl: null })

export function BrandProvider({ value, children }: { value: ClientBrand; children: React.ReactNode }) {
  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>
}

/** Business name, tagline and logo from Site Settings (empty until they are set). */
export const useBrand = () => useContext(BrandContext)
