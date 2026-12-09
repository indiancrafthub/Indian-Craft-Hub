/**
 * Client-side event API used by public components (forms, newsletter confirmation). Safe to import
 * from any client component: it only queues events; the Tracker decides whether and where they go.
 */
export type TrackFn = (name: string, params?: Record<string, unknown>, opts?: { dedupeKey?: string }) => void

declare global {
  interface Window {
    __ichTrack?: TrackFn
    __ichQueue?: [string, Record<string, unknown>, { dedupeKey?: string } | undefined][]
  }
}

export const track: TrackFn = (name, params = {}, opts) => {
  if (typeof window === 'undefined') return
  if (window.__ichTrack) return window.__ichTrack(name, params, opts)
  ;(window.__ichQueue ??= []).push([name, params, opts])
}
