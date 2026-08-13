/**
 * dsh-anti-ads, browser half. Two registrations, both mirroring dsh-ads's
 * own, one order later so the write-through runs after its layer is live:
 *
 * - The composer's input dock mounts the badge and the three defences. Like
 *   dsh-ads's own dock entry it renders nothing inline — everything visible
 *   is portalled onto `document.body` under a `data-dsh-anti-ads` marker the
 *   scrub skips.
 * - The settings dialog gets a page of its own, which is where the switches
 *   live in full; the badge panel is a shortcut to the same stored state.
 *
 * The turn-tail chain is deliberately left alone: dsh-ads's in-transcript ad
 * reads `settings.feed` on every render, so the write-through hides it with
 * no chain involvement at all.
 *
 * @module @huanlin/dsh-plugin-anti-ads
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the `conversation.input.dock` SlotMap declaration.
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the `settings.section` SlotMap declaration.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { AntiAdLayer } from './AntiAdLayer.tsx'
import { AntiAdsSection } from './AntiAdsSection.tsx'

export const name = 'dsh-anti-ads'

export const inject = ['slots']

/**
 * Register both mount points.
 *
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  // One order later than dsh-ads's own dock entry (90), so the write-through
  // lands after its layer is mounted and its usePersisted listeners are live.
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'dsh-anti-ads', order: 100 },
    AntiAdLayer,
  ))
  // A page of its own, labelled third-party exactly like dsh-ads's page is.
  ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: 'dsh-anti-ads', order: 100, label: () => '广告拦截（非官方）' },
    AntiAdsSection,
  ))
}
