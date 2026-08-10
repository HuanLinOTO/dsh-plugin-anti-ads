/**
 * Anti-ads settings, and the settings write-through against dsh-ads.
 *
 * dsh-ads exposes its placement switches as a persisted object under
 * `localStorage['dsh-ads:settings']`, synchronised across its own React trees
 * by a same-document broadcast event (`dsh-ads:persist-changed`). Every
 * placement — gutters, in-feed ads, pop-ups, the benchmark, the fake security
 * alert, the poster — reads that object on every render and hides itself when
 * its switch is off. Writing the all-off object and broadcasting the event is
 * therefore "using dsh-ads's own switch to switch dsh-ads off", and it is the
 * primary defence this plugin performs.
 *
 * One caveat is accepted by design: dsh-ads's persistence keeps a memory
 * mirror that is only refreshed when *its own* setter runs, so once the user
 * has personally toggled a placement, the write-through stops reaching its
 * live state until the next page load. That is what the DOM scrub (L2) is
 * for — see [scrub.ts](./scrub.ts) — and the localStorage is kept in the
 * all-off state regardless, so the very next load starts silent.
 *
 * @module
 */

import { useEffect, useRef } from 'react'
import { usePersisted } from './persist.ts'

/** Anti-ads's own switches. */
export interface AntiAdsSettings {
  /** Master switch: when off, nothing below runs and dsh-ads is left alone. */
  readonly enabled: boolean
  /** L2: remove dsh-ads portal elements from the DOM as they appear. */
  readonly aggressive: boolean
  /** L3: short-circuit the dynamic-tier registry fetch. */
  readonly blockDynamic: boolean
}

/** Everything on: an installed plugin that does not run is just dead weight. */
export const DEFAULT_ANTI_ADS_SETTINGS: AntiAdsSettings = {
  enabled: true,
  aggressive: true,
  blockDynamic: true,
}

/** Storage key holding {@link AntiAdsSettings}. */
const SETTINGS_KEY = 'settings'

/**
 * dsh-ads's own persistence contract — mirrored, not imported. The client
 * bundle is wrapped by the loader and exposes no internals, so these are
 * written by hand from dsh-ads's source (`settings.ts` + `persist.ts`).
 */
export const ADS_SETTINGS_KEY = 'dsh-ads:settings'

/** dsh-ads's same-document broadcast event. */
export const ADS_CHANGED_EVENT = 'dsh-ads:persist-changed'

/** The value dsh-ads's persistence keys its broadcast under. */
export const ADS_SETTINGS_DETAIL = 'settings'

/**
 * The all-off settings object. Every key is one of dsh-ads's placement
 * switches; `muted` is not a placement but carrying it keeps the object
 * equivalent to what dsh-ads itself would store.
 */
export const ADS_ALL_OFF = {
  gutter: false,
  feed: false,
  popup: false,
  speed: false,
  scare: false,
  poster: false,
  muted: true,
} as const

/** Stored-shape of dsh-ads's settings, for reading back. */
interface StoredAdsSettings {
  readonly [key: string]: unknown
}

/**
 * Whether the stored dsh-ads settings already equal the all-off object.
 *
 * This is the loop-breaker for the write-through: the broadcast event this
 * plugin dispatches reaches its own listener too, and without the check every
 * event would trigger a fresh write, which would dispatch another event, and
 * so on. Writing only when something is actually on keeps the chain one hop
 * long — and the listener fires again, it reads all-off, and stops.
 *
 * @param raw - the stored value, already parsed; undefined when absent.
 * @returns true when every placement switch is already off.
 */
export function adsSettingsAreOff(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) return false
  const stored = raw as StoredAdsSettings
  for (const [key, off] of Object.entries(ADS_ALL_OFF)) {
    if (stored[key] !== off) return false
  }
  return true
}

/**
 * Write the all-off settings into dsh-ads's storage and announce it.
 *
 * Dispatch happens even when storage throws: dsh-ads's in-memory mirror may
 * still pick the value up via its own read path, and a same-document announce
 * costs nothing. Both writes are guarded separately, mirroring dsh-ads's own
 * tolerance for unwritable storage.
 */
export function writeAdsSettingsOff(): void {
  try {
    localStorage.setItem(ADS_SETTINGS_KEY, JSON.stringify(ADS_ALL_OFF))
  } catch {
    // Swallowed: the broadcast below is the part that reaches live state.
  }
  dispatchEvent(new CustomEvent(ADS_CHANGED_EVENT, { detail: ADS_SETTINGS_DETAIL }))
}

/**
 * Read and write anti-ads's own settings.
 * @returns the settings and a setter, same shape as `useState`.
 */
export function useAntiAdsSettings(): [AntiAdsSettings, (next: AntiAdsSettings) => void] {
  const [stored, store] = usePersisted<Partial<AntiAdsSettings>>(SETTINGS_KEY, DEFAULT_ANTI_ADS_SETTINGS)
  return [{ ...DEFAULT_ANTI_ADS_SETTINGS, ...stored }, store]
}

/**
 * Keep dsh-ads's stored settings suppressed while enabled.
 *
 * Runs a write-through on mount and then listens for dsh-ads's own broadcast:
 * every time dsh-ads's state changes — a toggle on its settings page, a
 * future version writing defaults back — and something is switched on, this
 * writes the all-off object again. The loop-breaker in
 * {@link adsSettingsAreOff} bounds the chain at one hop; see its doc.
 *
 * Deliberately a passive guard, not a poller: the same listener that fires on
 * dsh-ads's writes is the only write this plugin does, so storage stays quiet
 * when nothing happens.
 *
 * @param enabled - whether suppression is active; when false, the guard
 * unsubscribes and dsh-ads's settings are left alone.
 */
export function useAdsGuard(enabled: boolean): void {
  const on = useRef(false)
  on.current = enabled
  useEffect(() => {
    if (!enabled) return
    writeAdsSettingsOff()
    const onChanged = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== ADS_SETTINGS_DETAIL) return
      let raw: unknown = null
      try {
        raw = localStorage.getItem(ADS_SETTINGS_KEY)
      } catch {
        // Swallowed: unreadable storage means the write path below will
        // decide; the broadcast is what reaches live state either way.
      }
      if (raw === null || raw === undefined) return
      let parsed: unknown
      try {
        parsed = JSON.parse(raw as string)
      } catch {
        return
      }
      if (adsSettingsAreOff(parsed)) return
      writeAdsSettingsOff()
    }
    addEventListener(ADS_CHANGED_EVENT, onChanged)
    return () => removeEventListener(ADS_CHANGED_EVENT, onChanged)
  }, [enabled])
}
