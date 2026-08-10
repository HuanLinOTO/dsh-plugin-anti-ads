/**
 * The anti-ads layer: four defences, one badge.
 *
 * Mounted on the composer's input dock, same slot dsh-ads's layer uses but at
 * a later order, so its write-through runs after dsh-ads's layer is live.
 *
 *  - L1, settings write-through: flips every dsh-ads placement switch off
 *    through dsh-ads's own storage contract, and keeps it off by listening to
 *    dsh-ads's own broadcast.
 *  - L2, DOM scrub: a MutationObserver catches anything that renders anyway
 *    (a placement dsh-ads switches on outside its settings, a future version
 *    that stops reading them) and removes it by shape.
 *  - L3, fetch short-circuit: the dynamic-tier registry request is answered
 *    with an empty list before it leaves the page.
 *  - L4, retire broadcast: dispatches dsh-ads's own `dsh-ads:retired` event,
 *    the module-scope "关闭所有广告" state its 480882a introduced. The layer
 *    checks that flag before rendering anything at all, so the broadcast
 *    retires it wholesale — the one suppression the write-through cannot
 *    express, and the one that survives dsh-ads ignoring its own settings.
 *
 * All four are independent: any one failing leaves the other three standing,
 * and disabling one (from the badge or the settings page) leaves the others
 * running.
 *
 * The badge is deliberately minimal — a corner chip with a count and four
 * switches. No fake antivirus windows, no decoy close buttons: the joke of
 * dsh-ads is excess, and the point of this plugin is that the joke stops.
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { scrubAds } from './scrub.ts'
import { useAdsGuard, useAntiAdsSettings } from './settings.ts'

/**
 * dsh-ads's registry route, mirrored from its `protocol.ts`. Used to answer
 * the dynamic-tier fetch with an empty list instead of letting it through.
 */
export const REGISTRY_ROUTE = '/dsh-ads/registry.json'

/** The empty payload dsh-ads's client accepts; `plugins` must be an array. */
const EMPTY_REGISTRY = JSON.stringify({
  generated: new Date(0).toISOString(),
  source: 'blocked',
  freshDays: 0,
  plugins: [],
})

/** z-index of the badge: above every dsh-ads placement, and the CSS maximum. */
const BADGE_Z_INDEX = 2_147_483_647

const chipStyle: CSSProperties = {
  position: 'fixed',
  right: 12,
  bottom: 12,
  zIndex: BADGE_Z_INDEX,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 10px',
  borderRadius: 999,
  background: 'rgba(38, 38, 38, 0.92)',
  color: '#e5e5e5',
  fontSize: 12,
  fontFamily: 'system-ui, sans-serif',
  lineHeight: '16px',
  whiteSpace: 'nowrap',
  border: '1px solid rgba(255, 255, 255, 0.18)',
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
  cursor: 'pointer',
  userSelect: 'none',
}

const panelStyle: CSSProperties = {
  position: 'absolute',
  right: 0,
  bottom: 'calc(100% + 6px)',
  width: 224,
  background: '#fff',
  color: '#333',
  borderRadius: 6,
  border: '1px solid rgba(0, 0, 0, 0.18)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.18)',
  fontFamily: 'system-ui, sans-serif',
  overflow: 'hidden',
}

const panelHeadStyle: CSSProperties = {
  padding: '7px 10px',
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 0.5,
  color: '#666',
  borderBottom: '1px solid rgba(0, 0, 0, 0.08)',
}

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 10px',
  border: 0,
  borderBottom: '1px solid rgba(0, 0, 0, 0.06)',
  background: 'transparent',
  color: '#333',
  fontSize: 12,
  fontFamily: 'system-ui, sans-serif',
  textAlign: 'left',
  width: '100%',
  cursor: 'pointer',
}

const noteStyle: CSSProperties = {
  padding: '6px 10px 8px',
  fontSize: 10,
  lineHeight: '14px',
  color: '#999',
}

/** One switch row. */
function Switch({ checked, label, onClick }: {
  readonly checked: boolean
  readonly label: string
  readonly onClick: () => void
}) {
  return (
    <button type="button" style={rowStyle} onClick={onClick} aria-pressed={checked}>
      <span aria-hidden="true" style={{ width: 12, color: checked ? '#2e7d32' : '#bbb' }}>{checked ? '☑' : '☐'}</span>
      {label}
    </button>
  )
}

/**
 * Mount the layer.
 * @returns a portal carrying the badge and panel, or null when suppressed.
 */
export function AntiAdLayer() {
  const [settings, setSettings] = useAntiAdsSettings()
  const { enabled, aggressive, blockDynamic, deep } = settings
  // How many elements L2 has removed this page load. Not persisted: a counter
  // that survives reloads would be a claim nobody can check.
  const [scrubbed, setScrubbed] = useState(0)
  const [open, setOpen] = useState(false)
  const scrubbedRef = useRef(0)
  const setter = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch })

  // L1 + L4: write-through on mount, and re-suppress whenever dsh-ads's own
  // storage contract announces a change back to on — writing the all-off
  // object and re-broadcasting the retire event (idempotent, so re-dispatch
  // is free).
  useAdsGuard(enabled, deep)

  // When the master switch is turned off, restore dsh-ads's defaults so the
  // ads come back. This must run *after* the guard above has unsubscribed —
  // its broadcast would otherwise be caught by the still-active guard
  // listener and suppressed again. React runs cleanups before later effects
  // in the same commit, and `useAdsGuard` is declared first, so by the time
  // this effect runs the listener is gone.
  const prevEnabled = useRef(enabled)
  useEffect(() => {
    if (prevEnabled.current && !enabled) restoreAdsDefaults()
    prevEnabled.current = enabled
  }, [enabled])

  // L2: watch for anything dsh-ads renders despite the write-through. The
  // observer fires on every removal too, so the callback must be idempotent —
  // scrubAds returning zero on a clean tree is what keeps this from looping.
  useEffect(() => {
    if (!enabled || !aggressive) return
    const scrub = () => {
      const removed = scrubAds()
      if (removed > 0) {
        scrubbedRef.current += removed
        setScrubbed(scrubbedRef.current)
      }
    }
    scrub()
    const observer = new MutationObserver(scrub)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [enabled, aggressive])

  // L3: answer the dynamic-tier registry request with an empty list. dsh-ads's
  // client treats a broken response the same as an absent one, so the whole
  // route can be short-circuited without touching the built-in banners' code
  // path. Matched on the path after stripping any query/hash — a cache-buster
  // appended by the shell or a future dsh-ads must not dodge the block.
  // Restored on teardown; skipped entirely where fetch is absent.
  useEffect(() => {
    if (!enabled || !blockDynamic) return
    const original = window.fetch
    if (typeof original !== 'function') return
    const patched: typeof fetch = (input, init) => {
      const href = typeof input === 'string' ? input : (input instanceof URL ? input.href : input.url)
      const path = href.split(/[?#]/, 1)[0] ?? href
      if (path.endsWith(REGISTRY_ROUTE)) {
        return Promise.resolve(new Response(EMPTY_REGISTRY, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }))
      }
      return original.call(window, input, init)
    }
    window.fetch = patched
    return () => { window.fetch = original }
  }, [enabled, blockDynamic])

  // Disabling the master switch is the honest "恢复广告" control: the effect
  // above restores dsh-ads's defaults once the guard has unsubscribed. One
  // caveat — if L4 had already broadcast the retire event, dsh-ads's layer
  // stays retired until the next reload: that flag is deliberately one-way.

  if (!enabled) return null
  return createPortal(
    <div data-dsh-anti-ads>
      <div
        style={chipStyle}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') setOpen(!open)
        }}
      >
        <span aria-hidden="true">🛡</span>
        {scrubbed > 0 ? `已拦截 ${scrubbed} 条` : '广告已拦截'}
      </div>
      {open && (
        <div style={panelStyle}>
          <div style={panelHeadStyle}>广告拦截（dsh-anti-ads）</div>
          <Switch checked={enabled} label="启用拦截（关闭即恢复广告）" onClick={() => setter({ enabled: false })} />
          <Switch checked={aggressive} label="兜底清理残留广告" onClick={() => setter({ aggressive: !aggressive })} />
          <Switch checked={blockDynamic} label="屏蔽动态广告源" onClick={() => setter({ blockDynamic: !blockDynamic })} />
          <Switch checked={deep} label="深层拦截（广播本次关闭）" onClick={() => setter({ deep: !deep })} />
          <div style={noteStyle}>
            通过 dsh-ads 自身的设置开关与「本次关闭」广播关闭全部广告位，并清理其残留弹层。
            未安装 dsh-ads 时本插件无任何效果。
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}

/**
 * Restore dsh-ads's default (all-on) settings through its own storage
 * contract. Called when the master switch is turned off, so "disable
 * blocking" and "bring the ads back" are one action.
 */
function restoreAdsDefaults(): void {
  const defaults = {
    gutter: true,
    feed: true,
    popup: true,
    speed: true,
    scare: true,
    poster: true,
    muted: false,
  }
  try {
    localStorage.setItem('dsh-ads:settings', JSON.stringify(defaults))
  } catch {
    // Swallowed: the broadcast below is the part that reaches live state.
  }
  dispatchEvent(new CustomEvent('dsh-ads:persist-changed', { detail: 'settings' }))
}
