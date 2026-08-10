// @vitest-environment jsdom

/**
 * Client tests: the three defences assembled in the layer.
 *
 * Rendering the real component against a real jsdom document, not mocking
 * React: the write-through, the observer, and the fetch patch each get one
 * test that proves the defence acts on the live DOM/storage surface it would
 * in a session.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React from 'react'
import { act } from 'react-dom/test-utils'
import { createRoot } from 'react-dom/client'
import { AntiAdLayer, REGISTRY_ROUTE } from '../src/client/AntiAdLayer.tsx'
import { ADS_CHANGED_EVENT, ADS_SETTINGS_DETAIL, ADS_SETTINGS_KEY, ADS_ALL_OFF } from '../src/client/settings.ts'
import { scrubAds, ANTIADS_ATTR } from '../src/client/scrub.ts'
import { clearPersisted } from '../src/client/persist.ts'

/** Build a fake dsh-ads portal root, exactly as its AdLayer would. */
function adsPortal(): HTMLElement {
  const el = document.createElement('div')
  Object.assign(el.style, {
    position: 'fixed',
    inset: '0px',
    zIndex: '2147400000',
    pointerEvents: 'none',
  })
  document.body.appendChild(el)
  return el
}

beforeEach(() => {
  localStorage.clear()
  clearPersisted()
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('AntiAdLayer', () => {
  it('writes dsh-ads settings all-off on mount', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    const stored = JSON.parse(localStorage.getItem(ADS_SETTINGS_KEY) as string)
    expect(stored).toEqual(ADS_ALL_OFF)
    act(() => reactRoot.unmount())
  })

  it('re-broadcasts suppression when dsh-ads settings come back on', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    // Simulate dsh-ads writing its own defaults back.
    localStorage.setItem(ADS_SETTINGS_KEY, JSON.stringify({ ...ADS_ALL_OFF, gutter: true }))
    dispatchEvent(new CustomEvent(ADS_CHANGED_EVENT, { detail: ADS_SETTINGS_DETAIL }))
    expect(JSON.parse(localStorage.getItem(ADS_SETTINGS_KEY) as string)).toEqual(ADS_ALL_OFF)
    act(() => reactRoot.unmount())
  })

  it('scrubs a dsh-ads portal that appears after mount', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    const portal = adsPortal()
    // The observer fires on a microtask; give it a tick.
    await vi.waitFor(() => {
      expect(portal.parentElement).toBe(null)
    })
    act(() => reactRoot.unmount())
  })

  it('answers the registry route with an empty list', async () => {
    // jsdom's window has no fetch of its own; hand it Node's so the patch
    // has something to stand in front of.
    window.fetch = fetch
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    const response = await window.fetch(REGISTRY_ROUTE)
    const payload = await response.json() as { plugins: unknown[] }
    expect(payload.plugins).toEqual([])
    act(() => reactRoot.unmount())
  })

  it('lets unrelated fetches through', async () => {
    const mock = vi.fn(() => Promise.resolve(new Response('ok')))
    window.fetch = mock
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    const response = await window.fetch('/other')
    expect(response.status).toBe(200)
    expect(mock).toHaveBeenCalledWith('/other', undefined)
    act(() => reactRoot.unmount())
  })

  it('marks its own portal so the scrub skips it', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    const badge = document.querySelector<HTMLElement>(`[${ANTIADS_ATTR}]`)
    expect(badge).not.toBeNull()
    // Scrubbing the document must not remove the badge itself.
    expect(scrubAds()).toBe(0)
    expect(badge?.parentElement).toBe(document.body)
    act(() => reactRoot.unmount())
  })

  it('renders nothing and stops guarding when disabled', () => {
    // Persist the disabled state first, then mount.
    localStorage.setItem('dsh-anti-ads:settings', JSON.stringify({ enabled: false, aggressive: true, blockDynamic: true }))
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    expect(document.querySelector(`[${ANTIADS_ATTR}]`)).toBeNull()
    // No write-through happens: dsh-ads's settings are left alone.
    expect(localStorage.getItem(ADS_SETTINGS_KEY)).toBeNull()
    act(() => reactRoot.unmount())
  })

  it('restores dsh-ads defaults when the master switch is turned off', () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    const reactRoot = createRoot(root)
    act(() => reactRoot.render(React.createElement(AntiAdLayer)))
    // Click the badge chip (the role=button div inside the marked container),
    // then the master switch row (the first button inside the panel).
    const chip = document.querySelector<HTMLElement>(`[${ANTIADS_ATTR}] > div[role="button"]`) as HTMLElement
    act(() => { chip.click() })
    const rows = document.querySelectorAll<HTMLButtonElement>('button[type="button"]')
    act(() => { rows[0]?.click() })
    const stored = JSON.parse(localStorage.getItem(ADS_SETTINGS_KEY) as string)
    expect(stored.gutter).toBe(true)
    expect(stored.poster).toBe(true)
    expect(stored.muted).toBe(false)
    act(() => reactRoot.unmount())
  })
})
