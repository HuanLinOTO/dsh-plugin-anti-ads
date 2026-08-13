/**
 * The plugin's page in the host's own settings dialog.
 *
 * Sits beside dsh-ads's own page in the settings nav and writes the same
 * anti-ads state the badge panel does — the two stay in step through the
 * persistence layer's same-document broadcast. This is the *only* place to
 * turn blocking back on once the badge has been switched off (the badge
 * unmounts when disabled), which is why the master switch lives here first
 * and the badge mirrors it.
 *
 * Styled with inline rules rather than the shell's CSS modules, whose class
 * names are per-build hashes and not importable from outside. Every colour is
 * either inherited or a neutral alpha, so the page follows the host's light
 * and dark themes without knowing which one is on — same convention as
 * dsh-ads's own section.
 *
 * @module
 */

import type { CSSProperties } from 'react'
import { useAntiAdsSettings } from './settings.ts'

const REPO_URL = 'https://github.com/huanlinoto/dsh-plugin-anti-ads'

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 24,
  padding: '14px 0',
  borderTop: '1px solid rgba(128, 128, 128, 0.22)',
}

const labelStyle: CSSProperties = { fontSize: 15, lineHeight: 1.4 }

const blurbStyle: CSSProperties = { fontSize: 13, lineHeight: 1.5, opacity: 0.55, marginTop: 2 }

const sourceStyle: CSSProperties = {
  marginBottom: 14,
  padding: '10px 12px',
  borderRadius: 8,
  background: 'rgba(128, 128, 128, 0.12)',
  fontSize: 13,
  lineHeight: 1.6,
  opacity: 0.8,
}

const linkStyle: CSSProperties = { color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2 }

/** A pill switch, same shape as dsh-ads's own section uses. */
function Toggle({ on, label, onToggle }: { readonly on: boolean; readonly label: string; readonly onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      style={{
        flex: '0 0 auto',
        position: 'relative',
        width: 44,
        height: 26,
        padding: 0,
        border: 0,
        borderRadius: 13,
        background: on ? '#2f6fed' : 'rgba(128, 128, 128, 0.35)',
        transition: 'background 160ms ease',
        cursor: 'pointer',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 3,
          left: on ? 21 : 3,
          width: 20,
          height: 20,
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
          transition: 'left 160ms ease',
        }}
      />
    </button>
  )
}

/**
 * Draw the settings page.
 * @returns the section content column.
 */
export function AntiAdsSection() {
  const [settings, setSettings] = useAntiAdsSettings()
  const set = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch })
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={sourceStyle}>
        <div>
          本页由社区插件{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer noopener" style={linkStyle}>
            @huanlin/dsh-plugin-anti-ads
          </a>{' '}
          提供，非 DeepSeek 官方功能。
        </div>
        <div style={{ marginTop: 2 }}>仅对 dsh-ads 生效；未安装 dsh-ads 时本插件无任何效果。</div>
      </div>
      <div style={{ ...blurbStyle, marginBottom: 6, opacity: 0.6 }}>
        拦截方式：写入 dsh-ads 自身的设置使其关闭全部广告位，广播其「本次关闭」事件，并清理残留弹层。
      </div>
      <div style={rowStyle}>
        <div>
          <div style={labelStyle}>🛡 启用拦截</div>
          <div style={blurbStyle}>关闭后恢复 dsh-ads 的默认设置，广告回到页面</div>
        </div>
        <Toggle on={settings.enabled} label="启用拦截" onToggle={() => set({ enabled: !settings.enabled })} />
      </div>
      <div style={rowStyle}>
        <div>
          <div style={labelStyle}>🧹 兜底清理残留广告</div>
          <div style={blurbStyle}>监听页面变化，自动移除绕过设置的广告弹层</div>
        </div>
        <Toggle on={settings.aggressive} label="兜底清理残留广告" onToggle={() => set({ aggressive: !settings.aggressive })} />
      </div>
      <div style={rowStyle}>
        <div>
          <div style={labelStyle}>📡 屏蔽动态广告源</div>
          <div style={blurbStyle}>拦截 dsh-ads 的社区插件广告目录请求</div>
        </div>
        <Toggle on={settings.blockDynamic} label="屏蔽动态广告源" onToggle={() => set({ blockDynamic: !settings.blockDynamic })} />
      </div>
      <div style={rowStyle}>
        <div>
          <div style={labelStyle}>🧯 深层拦截（广播本次关闭）</div>
          <div style={blurbStyle}>向 dsh-ads 广播其自身的「本次会话关闭」事件，整个广告层隐藏到刷新</div>
        </div>
        <Toggle on={settings.deep} label="深层拦截（广播本次关闭）" onToggle={() => set({ deep: !settings.deep })} />
      </div>
      <div style={{ ...blurbStyle, marginTop: 18 }}>
        关闭「启用拦截」会同时把 dsh-ads 的设置恢复为默认；若「深层拦截」已广播过本次关闭，dsh-ads
        的广告层要到刷新页面后才会回来。
      </div>
    </div>
  )
}
