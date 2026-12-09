'use client'

import { useEffect } from 'react'

import { track } from '@/analytics/track'

/** Sends one conversion event after render; the key makes refreshes and repeats count once. */
export function ConversionPing({ name, params, dedupeKey }: { name: string; params: Record<string, string>; dedupeKey: string }) {
  useEffect(() => {
    track(name, params, { dedupeKey })
  }, [name, params, dedupeKey])
  return null
}
