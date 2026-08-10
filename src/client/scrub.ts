/**
 * DOM scrub: identify and remove dsh-ads's portalled layer.
 *
 * The settings write-through in [settings.ts](./settings.ts) is the primary
 * defence — it flips every placement switch off through dsh-ads's own
 * persistence contract, so the layer renders nothing on its own. This module
 * is the secondary defence: when dsh-ads upgrades to a version that adds a
 * placement ignoring those settings, or when something writes the settings
 * back on between ticks, the MutationObserver driven from [AntiAdLayer.tsx]
 * (./AntiAdLayer.tsx) catches the portal by shape and pulls it.
 *
 * Identification is by inline style rather than class name: the shell's class
 * names are per-build CSS-module hashes, and dsh-ads's own classNames are not
 * a contract. The inline styles React writes at mount are stable, unique
 * enough to be unambiguous, and cheap to read.
 *
 * @module
 */

/** z-index of dsh-ads's portalled root container; see AdLayer.tsx:476. */
export const ADS_ROOT_Z_INDEX = 2_147_400_000

/**
 * Lower bound of dsh-ads's z-index band. AdBanner rows add a small integer to
 * the base; every other placement (ToastPopup, VirusToast, SpeedToast,
 * GamePoster, Lightbox) sits at or above it. 2^31 − 1 is the legal maximum
 * for the CSS property, which makes a tidy upper bound.
 */
export const ADS_Z_INDEX_MIN = ADS_ROOT_Z_INDEX

/** Upper bound of dsh-ads's z-index band; 2^31 − 1, the CSS maximum. */
export const ADS_Z_INDEX_MAX = 2_147_483_647

/**
 * Marker this plugin puts on its own portalled root, so scrub does not turn on
 * itself. The value is irrelevant; presence is what matters.
 */
export const ANTIADS_ATTR = 'data-dsh-anti-ads'

/**
 * Whether an element carries this plugin's marker, or sits inside one that
 * does. The scrub walks a subtree; without this, the observer would catch its
 * own badge and remove it the instant it mounted.
 *
 * @param el - the element to test.
 * @returns true when the element or any ancestor is marked.
 */
export function hasAntiAdsAncestor(el: Element): boolean {
  let cur: Element | null = el
  while (cur !== null) {
    if (cur.hasAttribute(ANTIADS_ATTR)) return true
    cur = cur.parentElement
  }
  return false
}

/**
 * Whether an element is dsh-ads's portalled root container.
 *
 * The signature is the four inline properties React sets at mount:
 * `position: fixed`, `inset: 0` (serialised by React as `'0px'`), the magic
 * z-index, and `pointer-events: none`. Together they describe a full-viewport
 * overlay that passes clicks through — a shape no first-party shell surface
 * has, and the only place dsh-ads mounts a portal onto `document.body`.
 *
 * @param el - any element.
 * @returns true when the element matches the root portal signature.
 */
export function isAdsRoot(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false
  const s = el.style
  return s.position === 'fixed'
    && s.inset === '0px'
    && s.zIndex === String(ADS_ROOT_Z_INDEX)
    && s.pointerEvents === 'none'
}

/**
 * Whether an element is a dsh-ads placement sitting loose on `document.body`
 * rather than inside the root portal.
 *
 * The root is what AdLayer mounts, but every individual placement (AdBanner,
 * ToastPopup, VirusToast, SpeedToast, GamePoster, Lightbox) also renders with
 * `position: fixed` and a z-index in the band. A future dsh-ads version could
 * portal one of those directly — or the root could be removed while its
 * children are mid-render — and catching them by band is what makes the scrub
 * robust against structural changes that keep the styling contract.
 *
 * @param el - any element.
 * @returns true when the element matches a standalone placement signature.
 */
export function isAdsChild(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false
  const s = el.style
  if (s.position !== 'fixed') return false
  const z = Number(s.zIndex)
  return Number.isInteger(z) && z >= ADS_Z_INDEX_MIN && z <= ADS_Z_INDEX_MAX
}

/**
 * Remove every dsh-ads element under a root.
 *
 * Two passes, both by static `querySelectorAll` so removals during iteration
 * are safe: roots first (their removal orphans any children already drawn),
 * then standalone placements for the structural-change case above. Returns
 * the count removed, which the badge reports as "已拦截" — the only feedback
 * the user gets that the secondary defence did anything.
 *
 * @param root - where to scan; defaults to `document` for the live DOM.
 * @returns the number of elements removed.
 */
export function scrubAds(root: ParentNode = document): number {
  const candidates: HTMLElement[] = []
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (hasAntiAdsAncestor(el)) continue
    if (isAdsRoot(el) || isAdsChild(el)) candidates.push(el)
  }
  let count = 0
  for (const el of candidates) {
    // A candidate collected as a child may sit inside one collected as a
    // root; removing the root orphans it, and calling `.remove()` on an
    // already-detached element is a no-op but the count would lie. Skip
    // anything that lost its connection during the sweep — checked with
    // `isConnected` because jsdom keeps a detached element's `parentElement`
    // pointing at its removed parent.
    if (!el.isConnected) continue
    el.remove()
    count += 1
  }
  return count
}
