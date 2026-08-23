window.__ModuleLoader__.load({
	id: "@huanlin/dsh-plugin-anti-ads",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_dom = require("react-dom");
		let react_jsx_runtime = require("react/jsx-runtime");
		/**
		* Whether an element sits inside a skip scope — the badge node or any of its
		* descendants. Replaces the attribute-based {@link hasAntiAdsAncestor} in the
		* scrub: dsh-ads can copy the `data-dsh-anti-ads` attribute onto its own root,
		* but it cannot make its root *be* the badge node.
		*
		* @param el - the element to test.
		* @param skip - the badge root to skip, or null/undefined for no skip.
		* @returns true when the element is the skip node or inside it.
		*/
		function isInsideScope(el, skip) {
			if (skip == null) return false;
			return el === skip || skip.contains(el);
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
		function isAdsRoot(el) {
			if (!(el instanceof HTMLElement)) return false;
			const s = el.style;
			return s.position === "fixed" && s.inset === "0px" && s.zIndex === String(21474e5) && s.pointerEvents === "none";
		}
		/**
		* Whether an element is a full-viewport, click-through overlay at a
		* z-index no first-party surface uses.
		*
		* The root's exact signature ({@link isAdsRoot}) pins all four inline
		* styles React writes at mount. A dsh-ads that changes any one of them —
		* serialising `inset: 0` as four longs, using a different z-index, adding a
		* wrapping div with the styles moved one level up — drops out of that
		* signature while still being the same thing: a layer that covers the
		* viewport, lets clicks pass through, and sits far above every real UI.
		*
		* The combination is what makes this safe to match loosely: `position:
		* fixed` + `pointer-events: none` + full viewport + z-index above a million
		* describes an invisible click-through ceiling. The shell's dialogs and
		* menus are interactive (auto), its loading surfaces cap out around
		* z 1100, and nothing first-party floats above a million — so the floor
		* cannot collide, and the rest of the signature makes an ad layer's root
		* the only plausible inhabitant of that space.
		*
		* @param el - any element.
		* @returns true when the element matches the loose overlay signature.
		*/
		function isAdsOverlay(el) {
			if (!(el instanceof HTMLElement)) return false;
			const s = el.style;
			if (s.position !== "fixed" || s.pointerEvents !== "none") return false;
			const z = Number(s.zIndex);
			if (!Number.isInteger(z) || z < 1e6) return false;
			if (s.inset === "0px") return true;
			return s.top === "0px" && s.left === "0px" && (s.width === "100vw" || s.width === "100%") && (s.height === "100vh" || s.height === "100%");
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
		function isAdsChild(el) {
			if (!(el instanceof HTMLElement)) return false;
			const s = el.style;
			if (s.position !== "fixed") return false;
			const z = Number(s.zIndex);
			return Number.isInteger(z) && z >= 21474e5 && z <= 2147483647;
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
		* The `skip` parameter is the badge's own DOM node: the scrub must not remove
		* itself. This is by **reference**, not by attribute — dsh-ads 0.2 copies the
		* `data-dsh-anti-ads` attribute onto its own root as a honeypot, so any
		* attribute-based skip would spare the ads too. A DOM node reference cannot
		* be forged.
		*
		* @param root - where to scan; defaults to `document` for the live DOM.
		* @param skip - the badge root to leave alone (and whose subtree to skip);
		* pass the badge's DOM node from the caller's ref. Defaults to null (no skip).
		* @returns the number of elements removed.
		*/
		function scrubAds(root = document, skip = null) {
			const candidates = [];
			for (const el of root.querySelectorAll("*")) {
				if (isInsideScope(el, skip)) continue;
				if (isAdsRoot(el) || isAdsOverlay(el) || isAdsChild(el)) candidates.push(el);
			}
			let count = 0;
			for (const el of candidates) {
				if (!el.isConnected) continue;
				el.remove();
				count += 1;
			}
			return count;
		}
		//#endregion
		//#region src/client/persist.ts
		/**
		* Anti-ads's own persistence.
		*
		* Mirror of dsh-ads's persist module, deliberately: the two plugins live in
		* the same document as separate React trees — anti-ads's dock badge and its
		* settings page are different slot entries — and the native `storage` event
		* only fires in *other* tabs. A same-document broadcast event with a
		* memory-first read keeps the two halves of this plugin agreeing the way
		* dsh-ads's own two halves agree, and reuses the exact mechanism anti-ads
		* defends against.
		*
		* @module
		*/
		/** Same-document change notification, scoped so it can never be mistaken for dsh-ads's. */
		const CHANGED = "dsh-anti-ads:persist-changed";
		/**
		* Last written value per key, kept in memory.
		*
		* Same reasoning as dsh-ads: storage can be unwritable (private-mode Safari,
		* sandboxed frames, jsdom), and without a memory mirror the broadcast would
		* hand every listener the stored value — i.e. roll a preference back to its
		* default the instant it changed. Durability across reloads is the only thing
		* lost when storage fails.
		*/
		const memory = /* @__PURE__ */ new Map();
		/**
		* A `useState` that mirrors into `localStorage` under `dsh-anti-ads:<key>`.
		*
		* @param key - suffix of the storage key.
		* @param initial - value used when nothing is stored or storage is unavailable.
		* @returns the current value and a setter, same shape as `useState`.
		*/
		function usePersisted(key, initial) {
			const read = (0, react.useCallback)(() => {
				if (memory.has(key)) return memory.get(key);
				try {
					const raw = localStorage.getItem(`dsh-anti-ads:${key}`);
					return raw === null ? initial : JSON.parse(raw);
				} catch {
					return initial;
				}
			}, [key]);
			const [value, setValue] = (0, react.useState)(read);
			const store = (0, react.useCallback)((next) => {
				memory.set(key, next);
				setValue(next);
				try {
					localStorage.setItem(`dsh-anti-ads:${key}`, JSON.stringify(next));
				} catch {}
				dispatchEvent(new CustomEvent(CHANGED, { detail: key }));
			}, [key]);
			(0, react.useEffect)(() => {
				const onChanged = (event) => {
					if (event.detail === key) setValue(read());
				};
				addEventListener(CHANGED, onChanged);
				return () => removeEventListener(CHANGED, onChanged);
			}, [key, read]);
			return [value, store];
		}
		//#endregion
		//#region src/client/settings.ts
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
		* L4 is a second, newer handle dsh-ads itself added: since 480882a its
		* "关闭所有广告" state is module-scope in `retire.ts` and reached by the
		* `dsh-ads:retired` same-document event. That flag is checked before any
		* render (`if (retired) return null`), so broadcasting it retires the whole
		* layer for the page load even if a future dsh-ads stops reading its own
		* settings — the one control the write-through cannot express.
		*
		* ## TOKEN defeat (dsh-ads 0.2)
		*
		* Since dsh-ads 0.2 (commit d49ed5a) the retire event carries a
		* module-private `Symbol('dsh-ads:retired')` as its `detail`, and the
		* `useRetired` listener rejects any event whose `detail` is not that exact
		* Symbol reference. A Symbol created with `Symbol()` (not `Symbol.for()`) is
		* unique per call and cannot be recreated by name, so a forged event
		* carrying no detail — or any detail that is not the same Symbol object — is
		* silently ignored. This defeats the previous `broadcastAdsRetired`, which
		* dispatched a bare event.
		*
		* The counter: {@link installRetireTokenCapture} patches the global
		* `CustomEvent` constructor so that the first time dsh-ads's own
		* `retireAds()` creates a real `dsh-ads:retired` event, the Symbol is
		* captured from the constructor's `init.detail` argument. Once captured,
		* {@link broadcastAdsRetired} dispatches with that exact Symbol reference,
		* and the listener accepts it. The capture is installed at module load and
		* is transparent — it only reads events of that one type, and creates them
		* unchanged.
		*
		* The Token is only available after `retireAds()` has run at least once
		* (dsh-ads calls it from its "关闭所有广告" button). Until then,
		* `broadcastAdsRetired` dispatches without detail (harmlessly ignored), and
		* L1–L3 carry the load. [AntiAdLayer.tsx](./AntiAdLayer.tsx) runs a
		* MutationObserver that auto-clicks dsh-ads's retire button the moment it
		* appears in the DOM (e.g. when the user opens the settings dialog), which
		* triggers `retireAds()` through dsh-ads's own code path — capturing the
		* Token and retiring the layer in one step.
		*
		* @module
		*/
		/** Everything on: an installed plugin that does not run is just dead weight. */
		const DEFAULT_ANTI_ADS_SETTINGS = {
			enabled: true,
			aggressive: true,
			blockDynamic: true,
			deep: true
		};
		/** Storage key holding {@link AntiAdsSettings}. */
		const SETTINGS_KEY = "settings";
		/**
		* dsh-ads's own persistence contract — mirrored, not imported. The client
		* bundle is wrapped by the loader and exposes no internals, so these are
		* written by hand from dsh-ads's source (`settings.ts` + `persist.ts`).
		*/
		const ADS_SETTINGS_KEY = "dsh-ads:settings";
		/** dsh-ads's same-document broadcast event. */
		const ADS_CHANGED_EVENT = "dsh-ads:persist-changed";
		/** The value dsh-ads's persistence keys its broadcast under. */
		const ADS_SETTINGS_DETAIL = "settings";
		/**
		* dsh-ads's module-scope retire event, since its 480882a. Any listener on
		* this retires the whole layer for the rest of the page load — see
		* `retire.ts` in the dsh-ads client bundle. Mirrored, not imported: the
		* bundle is loader-wrapped and exposes no internals.
		*/
		const ADS_RETIRED_EVENT = "dsh-ads:retired";
		/**
		* The module-private Symbol dsh-ads 0.2 stamps onto retire events as their
		* `detail`, and checks in its `useRetired` listener. We cannot recreate it
		* (a `Symbol()` call returns a fresh symbol every time), but we can capture
		* the real reference from dsh-ads's own `CustomEvent` construction — see
		* {@link installRetireTokenCapture}.
		*
		* `undefined` until captured; once set, it persists for the page load.
		*/
		let capturedRetireToken;
		/**
		* Whether the retire Token has been captured from a real dsh-ads event.
		* Exposed for tests and for the badge to report L4's readiness.
		* @returns true once dsh-ads's own `retireAds()` has been observed.
		*/
		function hasRetireToken() {
			return capturedRetireToken !== void 0;
		}
		/** Idempotency guard for {@link installRetireTokenCapture}. */
		let captureInstalled = false;
		/** Saved original `CustomEvent` for {@link uninstallRetireTokenCapture}. */
		let originalCustomEvent;
		/**
		* Patch the global `CustomEvent` constructor to capture dsh-ads's retire
		* Token.
		*
		* dsh-ads 0.2 creates its retire event as
		* `new CustomEvent('dsh-ads:retired', { detail: TOKEN })` where `TOKEN` is a
		* module-private `Symbol()`. The Symbol never leaves the module through any
		* other channel, so the only way to obtain a reference is to intercept the
		* `CustomEvent` constructor at the moment dsh-ads's own `retireAds()` calls
		* it.
		*
		* The patch is transparent: it creates the event via the original constructor
		* unchanged, and only reads `init.detail` when `type === 'dsh-ads:retired'`
		* and the detail is a Symbol. No other event type is affected. Installed once
		* at module load; safe to call again (no-op).
		*
		* The Token is only available after `retireAds()` has run — i.e. after
		* dsh-ads's "关闭所有广告" button has been pressed (the badge's
		* MutationObserver presses it automatically when it appears). Before that,
		* `broadcastAdsRetired` dispatches without detail and L1–L3 carry the load.
		*/
		function installRetireTokenCapture() {
			if (captureInstalled) return;
			if (typeof globalThis === "undefined" || typeof globalThis.CustomEvent !== "function") return;
			captureInstalled = true;
			originalCustomEvent = globalThis.CustomEvent;
			const Original = originalCustomEvent;
			const patched = function(type, init) {
				const event = new Original(type, init);
				if (type === "dsh-ads:retired") {
					const detail = init?.detail;
					if (typeof detail === "symbol" && capturedRetireToken === void 0) capturedRetireToken = detail;
				}
				return event;
			};
			patched.prototype = Original.prototype;
			Object.setPrototypeOf(patched, Original);
			globalThis.CustomEvent = patched;
		}
		installRetireTokenCapture();
		/**
		* The all-off settings object. Every key is one of dsh-ads's placement
		* switches; `muted` is not a placement but carrying it keeps the object
		* equivalent to what dsh-ads itself would store.
		*/
		const ADS_ALL_OFF = {
			gutter: false,
			feed: false,
			popup: false,
			speed: false,
			scare: false,
			poster: false,
			muted: true
		};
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
		function adsSettingsAreOff(raw) {
			if (typeof raw !== "object" || raw === null) return false;
			const stored = raw;
			for (const [key, off] of Object.entries(ADS_ALL_OFF)) if (stored[key] !== off) return false;
			return true;
		}
		/**
		* Write the all-off settings into dsh-ads's storage and announce it.
		*
		* Dispatch happens even when storage throws: dsh-ads's in-memory mirror may
		* still pick the value up via its own read path, and a same-document announce
		* costs nothing. Both writes are guarded separately, mirroring dsh-ads's own
		* tolerance for unwritable storage.
		*/
		function writeAdsSettingsOff() {
			try {
				localStorage.setItem(ADS_SETTINGS_KEY, JSON.stringify(ADS_ALL_OFF));
			} catch {}
			dispatchEvent(new CustomEvent(ADS_CHANGED_EVENT, { detail: ADS_SETTINGS_DETAIL }));
		}
		/**
		* Broadcast dsh-ads's own retire event.
		*
		* Since dsh-ads's 480882a its retire flag is module-scope and one-way, and
		* the whole layer (`AdLayer`) returns null the moment it is set — checked
		* before every placement, settings read or spawn timer. Dispatching the
		* event is therefore "pressing dsh-ads's own 关闭所有广告 button" the way the
		* write-through presses its switches, and it stays effective against a
		* future dsh-ads that stops reading its stored settings.
		*
		* One-way by design: dsh-ads has no un-retire, so a broadcast is never
		* reversed this page load — which is exactly the semantics anti-ads wants,
		* and why disabling the master switch restores defaults but the layer stays
		* hidden until the next reload.
		*
		* ## TOKEN (dsh-ads 0.2)
		*
		* Since dsh-ads 0.2 the listener checks `event.detail !== TOKEN` where TOKEN
		* is a module-private Symbol. A bare event (no detail) is silently ignored.
		* When the Token has been captured (via {@link installRetireTokenCapture},
		* after dsh-ads's own `retireAds()` has run at least once), this function
		* dispatches with that exact Symbol reference and the listener accepts it.
		* Before the Token is captured, the broadcast is a no-op on dsh-ads's side
		* — L1–L3 carry the load until the badge's MutationObserver auto-clicks the
		* retire button and captures it.
		*/
		function broadcastAdsRetired() {
			if (capturedRetireToken !== void 0) dispatchEvent(new CustomEvent(ADS_RETIRED_EVENT, { detail: capturedRetireToken }));
			else dispatchEvent(new CustomEvent(ADS_RETIRED_EVENT));
		}
		/**
		* Read and write anti-ads's own settings.
		* @returns the settings and a setter, same shape as `useState`.
		*/
		function useAntiAdsSettings() {
			const [stored, store] = usePersisted(SETTINGS_KEY, DEFAULT_ANTI_ADS_SETTINGS);
			return [{
				...DEFAULT_ANTI_ADS_SETTINGS,
				...stored
			}, store];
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
		* When `deep` is on, the retire event is broadcast on the same mount and on
		* the same re-arm: the write-through and the retire broadcast are two
		* handles on the same suppression, and re-dispatching an idempotent event
		* costs nothing. The broadcast is deliberately one-way — see
		* {@link broadcastAdsRetired} for why.
		*
		* Deliberately a passive guard, not a poller: the same listener that fires on
		* dsh-ads's writes is the only write this plugin does, so storage stays quiet
		* when nothing happens.
		*
		* @param enabled - whether suppression is active; when false, the guard
		* unsubscribes and dsh-ads's settings are left alone.
		* @param deep - whether the retire event is broadcast alongside the
		* write-through; independent of `enabled` only in the direction that matters
		* — toggling `deep` off leaves the write-through running.
		*/
		function useAdsGuard(enabled, deep) {
			(0, react.useEffect)(() => {
				if (!enabled) return;
				writeAdsSettingsOff();
				if (deep) broadcastAdsRetired();
				const onChanged = (event) => {
					if (event.detail !== "settings") return;
					let raw = null;
					try {
						raw = localStorage.getItem(ADS_SETTINGS_KEY);
					} catch {}
					if (raw === null || raw === void 0) return;
					let parsed;
					try {
						parsed = JSON.parse(raw);
					} catch {
						return;
					}
					if (adsSettingsAreOff(parsed)) return;
					writeAdsSettingsOff();
					if (deep) broadcastAdsRetired();
				};
				addEventListener(ADS_CHANGED_EVENT, onChanged);
				return () => removeEventListener(ADS_CHANGED_EVENT, onChanged);
			}, [enabled, deep]);
		}
		//#endregion
		//#region src/client/locales.ts
		/** Locale namespace id (matches the cordis.patch.yml plugin id). */
		const NS = "dsh-anti-ads";
		/** English dictionary. */
		const en = {
			navLabel: "Ad blocking (unofficial)",
			introBefore: "This page is provided by the community plugin",
			introAfter: "and is not an official DeepSeek feature.",
			scopeNote: "Only affects dsh-ads; this plugin does nothing when dsh-ads is not installed.",
			methodNote: "Blocks ads by writing dsh-ads's own settings to disable every ad slot, broadcasting its \"turn off\" event, and clearing leftover pop-ups.",
			enabledTitle: "🛡 Block ads",
			enabledDesc: "Turning this off restores dsh-ads's defaults and the ads come back",
			enabledAria: "Block ads",
			aggressiveTitle: "🧹 Sweep leftover ads",
			aggressiveDesc: "Watches page changes and removes ad pop-ups that bypass the settings",
			blockDynamicTitle: "📡 Block dynamic ad sources",
			blockDynamicDesc: "Intercepts dsh-ads's community-plugin ad directory requests",
			deepTitle: "🧯 Deep blocking (broadcast turn-off)",
			deepDesc: "Broadcasts dsh-ads's own \"turn off for this session\" event; the whole ad layer stays hidden until refresh",
			masterDisclaimer: "Turning off \"Block ads\" also restores dsh-ads's defaults; if deep blocking has already broadcast its session turn-off, dsh-ads's ad layer only comes back after a page refresh.",
			toggleAggressive: "Sweep leftover ads",
			toggleBlockDynamic: "Block dynamic ad sources",
			toggleDeep: "Deep blocking (broadcast turn-off)",
			blockedCount: "{count} blocked",
			blockedAll: "Ads blocked",
			panelTitle: "Ad blocking (dsh-anti-ads)",
			panelEnabled: "Block ads (disable to restore ads)",
			panelNoteBefore: "Turns off every ad slot through dsh-ads's own settings and its session turn-off broadcast, and clears leftover pop-ups.",
			panelNoteAfter: "Nothing happens when dsh-ads is not installed."
		};
		/** Chinese dictionary. */
		const zh = {
			navLabel: "广告拦截（非官方）",
			introBefore: "本页由社区插件",
			introAfter: "提供，非 DeepSeek 官方功能。",
			scopeNote: "仅对 dsh-ads 生效；未安装 dsh-ads 时本插件无任何效果。",
			methodNote: "拦截方式：写入 dsh-ads 自身的设置使其关闭全部广告位，广播其「本次关闭」事件，并清理残留弹层。",
			enabledTitle: "🛡 启用拦截",
			enabledDesc: "关闭后恢复 dsh-ads 的默认设置，广告回到页面",
			enabledAria: "启用拦截",
			aggressiveTitle: "🧹 兜底清理残留广告",
			aggressiveDesc: "监听页面变化，自动移除绕过设置的广告弹层",
			blockDynamicTitle: "📡 屏蔽动态广告源",
			blockDynamicDesc: "拦截 dsh-ads 的社区插件广告目录请求",
			deepTitle: "🧯 深层拦截（广播本次关闭）",
			deepDesc: "向 dsh-ads 广播其自身的「本次会话关闭」事件，整个广告层隐藏到刷新",
			masterDisclaimer: "关闭「启用拦截」会同时把 dsh-ads 的设置恢复为默认；若「深层拦截」已广播过本次关闭，dsh-ads 的广告层要到刷新页面后才会回来。",
			toggleAggressive: "兜底清理残留广告",
			toggleBlockDynamic: "屏蔽动态广告源",
			toggleDeep: "深层拦截（广播本次关闭）",
			blockedCount: "已拦截 {count} 条",
			blockedAll: "广告已拦截",
			panelTitle: "广告拦截（dsh-anti-ads）",
			panelEnabled: "启用拦截（关闭即恢复广告）",
			panelNoteBefore: "通过 dsh-ads 自身的设置开关与「本次关闭」广播关闭全部广告位，并清理其残留弹层。",
			panelNoteAfter: "未安装 dsh-ads 时本插件无任何效果。"
		};
		/**
		* Build a translate function over one bundled dictionary. Interpolates
		* `{name}` params so a missing param leaves the placeholder in place.
		* @param dict - the dictionary to read from.
		* @returns a keyed translate function.
		*/
		function makeT(dict) {
			return (key, params) => {
				const template = dict[key];
				if (params === void 0) return template;
				return template.replace(/\{(\w+)\}/g, (match, name) => params[name] === void 0 ? match : String(params[name]));
			};
		}
		/** The empty payload dsh-ads's client accepts; `plugins` must be an array. */
		const EMPTY_REGISTRY = JSON.stringify({
			generated: (/* @__PURE__ */ new Date(0)).toISOString(),
			source: "blocked",
			freshDays: 0,
			plugins: []
		});
		/**
		* Text that identifies dsh-ads's "关闭所有广告" button in the DOM. Two
		* variants exist: the settings-page button ("立刻关闭所有广告（刷新后恢复）")
		* and the poster's ⚙ menu button ("关闭所有广告"). Matching on the shared
		* substring catches both without coupling to either button's exact label or
		* location — and the text is a user-facing string dsh-ads is unlikely to
		* change without a major version.
		*/
		const RETIRE_BUTTON_TEXT = "关闭所有广告";
		/**
		* Find and click dsh-ads's own "关闭所有广告" button, if one is currently in
		* the DOM and enabled.
		*
		* This triggers `retireAds()` through dsh-ads's own code path — the only way
		* to obtain the module-private Symbol Token its listener checks (see
		* [settings.ts](./settings.ts) for the Token capture). The click also retires
		* the layer directly: `retireAds()` sets the module flag and dispatches the
		* event with the real Token, the `useRetired` listener accepts it, and the
		* AdLayer returns null.
		*
		* @returns true when a button was found and clicked.
		*/
		function clickRetireButton() {
			const buttons = document.querySelectorAll("button[type=\"button\"]");
			for (const btn of buttons) {
				if (btn.disabled) continue;
				if (!btn.textContent?.includes(RETIRE_BUTTON_TEXT)) continue;
				if (btn.closest("[data-dsh-anti-ads]") !== null) continue;
				btn.click();
				return true;
			}
			return false;
		}
		const chipStyle = {
			position: "fixed",
			right: 12,
			bottom: 12,
			zIndex: 2147483647,
			display: "flex",
			alignItems: "center",
			gap: 6,
			padding: "5px 10px",
			borderRadius: 999,
			background: "rgba(38, 38, 38, 0.92)",
			color: "#e5e5e5",
			fontSize: 12,
			fontFamily: "system-ui, sans-serif",
			lineHeight: "16px",
			whiteSpace: "nowrap",
			border: "1px solid rgba(255, 255, 255, 0.18)",
			boxShadow: "0 1px 4px rgba(0, 0, 0, 0.35)",
			cursor: "pointer",
			userSelect: "none"
		};
		const panelStyle = {
			position: "absolute",
			right: 0,
			bottom: "calc(100% + 6px)",
			width: 224,
			background: "#fff",
			color: "#333",
			borderRadius: 6,
			border: "1px solid rgba(0, 0, 0, 0.18)",
			boxShadow: "0 4px 16px rgba(0, 0, 0, 0.18)",
			fontFamily: "system-ui, sans-serif",
			overflow: "hidden"
		};
		const panelHeadStyle = {
			padding: "7px 10px",
			fontSize: 11,
			fontWeight: 700,
			letterSpacing: .5,
			color: "#666",
			borderBottom: "1px solid rgba(0, 0, 0, 0.08)"
		};
		const rowStyle$1 = {
			display: "flex",
			alignItems: "center",
			gap: 8,
			padding: "6px 10px",
			border: 0,
			borderBottom: "1px solid rgba(0, 0, 0, 0.06)",
			background: "transparent",
			color: "#333",
			fontSize: 12,
			fontFamily: "system-ui, sans-serif",
			textAlign: "left",
			width: "100%",
			cursor: "pointer"
		};
		const noteStyle = {
			padding: "6px 10px 8px",
			fontSize: 10,
			lineHeight: "14px",
			color: "#999"
		};
		/** One switch row. */
		function Switch({ checked, label, onClick }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				style: rowStyle$1,
				onClick,
				"aria-pressed": checked,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"aria-hidden": "true",
					style: {
						width: 12,
						color: checked ? "#2e7d32" : "#bbb"
					},
					children: checked ? "☑" : "☐"
				}), label]
			});
		}
		/**
		* Mount the layer.
		* @param props - the slot-provided locale seat (`t`), defaulting to the
		* bundled zh dict for direct mounts outside the slot system.
		* @returns a portal carrying the badge and panel, or null when suppressed.
		*/
		function AntiAdLayer({ t = makeT(zh) }) {
			const [settings, setSettings] = useAntiAdsSettings();
			const { enabled, aggressive, blockDynamic, deep } = settings;
			const [scrubbed, setScrubbed] = (0, react.useState)(0);
			const [open, setOpen] = (0, react.useState)(false);
			const scrubbedRef = (0, react.useRef)(0);
			const badgeRef = (0, react.useRef)(null);
			const setter = (patch) => setSettings({
				...settings,
				...patch
			});
			useAdsGuard(enabled, deep);
			const prevEnabled = (0, react.useRef)(enabled);
			(0, react.useEffect)(() => {
				if (prevEnabled.current && !enabled) restoreAdsDefaults();
				prevEnabled.current = enabled;
			}, [enabled]);
			(0, react.useEffect)(() => {
				if (!enabled || !aggressive) return;
				const scrub = () => {
					const removed = scrubAds(document, badgeRef.current);
					if (removed > 0) {
						scrubbedRef.current += removed;
						setScrubbed(scrubbedRef.current);
					}
				};
				scrub();
				const observer = new MutationObserver(scrub);
				observer.observe(document.body, {
					childList: true,
					subtree: true
				});
				return () => observer.disconnect();
			}, [enabled, aggressive]);
			(0, react.useEffect)(() => {
				if (!enabled || !blockDynamic) return;
				const original = window.fetch;
				if (typeof original !== "function") return;
				const patched = (input, init) => {
					const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
					if ((href.split(/[?#]/, 1)[0] ?? href).endsWith("/dsh-ads/registry.json")) return Promise.resolve(new Response(EMPTY_REGISTRY, {
						status: 200,
						headers: { "content-type": "application/json" }
					}));
					return original.call(window, input, init);
				};
				window.fetch = patched;
				return () => {
					window.fetch = original;
				};
			}, [enabled, blockDynamic]);
			(0, react.useEffect)(() => {
				if (!enabled || !deep) return;
				if (hasRetireToken()) return;
				const scan = () => {
					if (hasRetireToken()) return;
					clickRetireButton();
				};
				scan();
				const observer = new MutationObserver(scan);
				observer.observe(document.body, {
					childList: true,
					subtree: true
				});
				return () => observer.disconnect();
			}, [enabled, deep]);
			if (!enabled) return null;
			return (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-anti-ads": true,
				ref: badgeRef,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: chipStyle,
					role: "button",
					tabIndex: 0,
					"aria-expanded": open,
					onClick: () => setOpen(!open),
					onKeyDown: (event) => {
						if (event.key === "Enter" || event.key === " ") setOpen(!open);
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"aria-hidden": "true",
						children: "🛡"
					}), scrubbed > 0 ? t("blockedCount", { count: scrubbed }) : t("blockedAll")]
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: panelStyle,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: panelHeadStyle,
							children: t("panelTitle")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: enabled,
							label: t("panelEnabled"),
							onClick: () => setter({ enabled: false })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: aggressive,
							label: t("toggleAggressive"),
							onClick: () => setter({ aggressive: !aggressive })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: blockDynamic,
							label: t("toggleBlockDynamic"),
							onClick: () => setter({ blockDynamic: !blockDynamic })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: deep,
							label: t("toggleDeep"),
							onClick: () => setter({ deep: !deep })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: noteStyle,
							children: [t("panelNoteBefore"), t("panelNoteAfter")]
						})
					]
				})]
			}), document.body);
		}
		/**
		* Restore dsh-ads's default (all-on) settings through its own storage
		* contract. Called when the master switch is turned off, so "disable
		* blocking" and "bring the ads back" are one action.
		*/
		function restoreAdsDefaults() {
			const defaults = {
				gutter: true,
				feed: true,
				popup: true,
				speed: true,
				scare: true,
				poster: true,
				muted: false
			};
			try {
				localStorage.setItem("dsh-ads:settings", JSON.stringify(defaults));
			} catch {}
			dispatchEvent(new CustomEvent("dsh-ads:persist-changed", { detail: "settings" }));
		}
		//#endregion
		//#region src/client/AntiAdsSection.tsx
		const REPO_URL = "https://github.com/huanlinoto/dsh-plugin-anti-ads";
		const rowStyle = {
			display: "flex",
			alignItems: "center",
			justifyContent: "space-between",
			gap: 24,
			padding: "14px 0",
			borderTop: "1px solid rgba(128, 128, 128, 0.22)"
		};
		const labelStyle = {
			fontSize: 15,
			lineHeight: 1.4
		};
		const blurbStyle = {
			fontSize: 13,
			lineHeight: 1.5,
			opacity: .55,
			marginTop: 2
		};
		const sourceStyle = {
			marginBottom: 14,
			padding: "10px 12px",
			borderRadius: 8,
			background: "rgba(128, 128, 128, 0.12)",
			fontSize: 13,
			lineHeight: 1.6,
			opacity: .8
		};
		const linkStyle = {
			color: "inherit",
			textDecoration: "underline",
			textUnderlineOffset: 2
		};
		/** A pill switch, same shape as dsh-ads's own section uses. */
		function Toggle({ on, label, onToggle }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				role: "switch",
				"aria-checked": on,
				"aria-label": label,
				onClick: onToggle,
				style: {
					flex: "0 0 auto",
					position: "relative",
					width: 44,
					height: 26,
					padding: 0,
					border: 0,
					borderRadius: 13,
					background: on ? "#2f6fed" : "rgba(128, 128, 128, 0.35)",
					transition: "background 160ms ease",
					cursor: "pointer"
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"aria-hidden": "true",
					style: {
						position: "absolute",
						top: 3,
						left: on ? 21 : 3,
						width: 20,
						height: 20,
						borderRadius: "50%",
						background: "#fff",
						boxShadow: "0 1px 3px rgba(0, 0, 0, 0.3)",
						transition: "left 160ms ease"
					}
				})
			});
		}
		/**
		* Draw the settings page.
		* @param props - the slot-provided locale seat (`t`), defaulting to the
		* bundled zh dict for direct mounts outside the slot system.
		* @returns the section content column.
		*/
		function AntiAdsSection({ t = makeT(zh) }) {
			const [settings, setSettings] = useAntiAdsSettings();
			const set = (patch) => setSettings({
				...settings,
				...patch
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					flexDirection: "column"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: sourceStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
							t("introBefore"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
								href: REPO_URL,
								target: "_blank",
								rel: "noreferrer noopener",
								style: linkStyle,
								children: "@huanlin/dsh-plugin-anti-ads"
							}),
							" ",
							t("introAfter")
						] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: { marginTop: 2 },
							children: t("scopeNote")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							...blurbStyle,
							marginBottom: 6,
							opacity: .6
						},
						children: t("methodNote")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: t("enabledTitle")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: t("enabledDesc")
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.enabled,
							label: t("enabledAria"),
							onToggle: () => set({ enabled: !settings.enabled })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: t("aggressiveTitle")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: t("aggressiveDesc")
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.aggressive,
							label: t("toggleAggressive"),
							onToggle: () => set({ aggressive: !settings.aggressive })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: t("blockDynamicTitle")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: t("blockDynamicDesc")
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.blockDynamic,
							label: t("toggleBlockDynamic"),
							onToggle: () => set({ blockDynamic: !settings.blockDynamic })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: t("deepTitle")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: t("deepDesc")
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.deep,
							label: t("toggleDeep"),
							onToggle: () => set({ deep: !settings.deep })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							...blurbStyle,
							marginTop: 18
						},
						children: t("masterDisclaimer")
					})
				]
			});
		}
		/**
		* All override dictionaries, keyed by language id, covering the full key
		* set. Registered with better-locale under the plugin namespace.
		*/
		const dicts = {
			ja: {
				navLabel: "広告ブロック（非公式）",
				introBefore: "このページはコミュニティプラグイン",
				introAfter: "が提供しており、DeepSeek 公式機能ではありません。",
				scopeNote: "dsh-ads にのみ有効です。dsh-ads が未インストールのとき本プラグインは何もしません。",
				methodNote: "広告をブロックする方法：dsh-ads 自身の設定にすべての広告枠を無効にする値を書き込み、その「今回の停止」イベントをブロードキャストし、残ったポップアップを除去します。",
				enabledTitle: "🛡 広告ブロック",
				enabledDesc: "オフにすると dsh-ads の既定設定が復元され、広告がページに戻ります",
				enabledAria: "広告ブロック",
				aggressiveTitle: "🧹 残存広告の掃除",
				aggressiveDesc: "ページの変化を監視し、設定を迂回する広告ポップアップを自動的に除去します",
				blockDynamicTitle: "📡 動的広告源をブロック",
				blockDynamicDesc: "dsh-ads のコミュニティプラグイン広告ディレクトリのリクエストを遮断します",
				deepTitle: "🧯 深層ブロック（今回の停止をブロードキャスト）",
				deepDesc: "dsh-ads 自身の「このセッションの停止」イベントをブロードキャストし、広告レイヤー全体をリフレッシュまで隠します",
				masterDisclaimer: "「広告ブロック」をオフにすると dsh-ads の設定も既定に戻ります。深層ブロックが今回の停止をブロードキャスト済みの場合、dsh-ads の広告レイヤーはページをリフレッシュするまで戻りません。",
				toggleAggressive: "残存広告の掃除",
				toggleBlockDynamic: "動的広告源をブロック",
				toggleDeep: "深層ブロック（今回の停止をブロードキャスト）",
				blockedCount: "{count} 件ブロック",
				blockedAll: "広告をブロックしました",
				panelTitle: "広告ブロック（dsh-anti-ads）",
				panelEnabled: "広告ブロック（オフで広告を復元）",
				panelNoteBefore: "dsh-ads 自身の設定スイッチと「今回の停止」ブロードキャストで全広告枠をオフにし、残存ポップアップも除去します。",
				panelNoteAfter: "dsh-ads が未インストールのとき本プラグインは何もしません。"
			},
			de: {
				navLabel: "Werbeblocker (inoffiziell)",
				introBefore: "Diese Seite wird vom Community-Plugin bereitgestellt",
				introAfter: "und ist keine offizielle DeepSeek-Funktion.",
				scopeNote: "Wirkt nur auf dsh-ads; ohne installiertes dsh-ads tut dieses Plugin nichts.",
				methodNote: "Blockt Werbung, indem es dsh-ads' eigene Einstellungen so schreibt, dass alle Werbeflächen deaktiviert sind, sein „Ausschalten\"-Ereignis sendet und übrig gebliebene Pop-ups entfernt.",
				enabledTitle: "🛡 Werbung blockieren",
				enabledDesc: "Das Abschalten stellt dsh-ads' Standardeinstellungen wieder her; die Werbung kehrt zurück",
				enabledAria: "Werbung blockieren",
				aggressiveTitle: "🧹 Restwerbung aufräumen",
				aggressiveDesc: "Beobachtet Seitenänderungen und entfernt Werbe-Pop-ups, die die Einstellungen umgehen",
				blockDynamicTitle: "📡 Dynamische Werbequellen blockieren",
				blockDynamicDesc: "Fängt Anfragen an dsh-ads' Werbeverzeichnis für Community-Plugins ab",
				deepTitle: "🧯 Tiefenblockierung (Ausschalten senden)",
				deepDesc: "Sendet dsh-ads' eigenes „für diese Sitzung ausschalten\"-Ereignis; die gesamte Werbeebene bleibt bis zum Neuladen verborgen",
				masterDisclaimer: "Das Abschalten von „Werbung blockieren\" stellt zugleich dsh-ads' Standardeinstellungen wieder her; wenn die Tiefenblockierung das Ausschalten bereits gesendet hat, erscheint dsh-ads' Werbeebene erst nach einem Seitenneuladen wieder.",
				toggleAggressive: "Restwerbung aufräumen",
				toggleBlockDynamic: "Dynamische Werbequellen blockieren",
				toggleDeep: "Tiefenblockierung (Ausschalten senden)",
				blockedCount: "{count} blockiert",
				blockedAll: "Werbung blockiert",
				panelTitle: "Werbeblocker (dsh-anti-ads)",
				panelEnabled: "Werbung blockieren (Abschalten stellt Werbung wieder her)",
				panelNoteBefore: "Schaltet alle Werbeflächen über dsh-ads' eigene Einstellungen und sein Sitzungs-Ausschalten aus und entfernt übrig gebliebene Pop-ups.",
				panelNoteAfter: "Ohne installiertes dsh-ads tut dieses Plugin nichts."
			},
			fr: {
				navLabel: "Blocage des pubs (non officiel)",
				introBefore: "Cette page est fournie par le plugin communautaire",
				introAfter: "et n'est pas une fonctionnalité officielle de DeepSeek.",
				scopeNote: "Ne concerne que dsh-ads ; ce plugin ne fait rien si dsh-ads n'est pas installé.",
				methodNote: "Bloque les pubs en écrivant les propres réglages de dsh-ads pour désactiver tous les emplacements, en diffusant son événement « désactiver » et en nettoyant les fenêtres pop-up restantes.",
				enabledTitle: "🛡 Bloquer les pubs",
				enabledDesc: "Le désactiver restaure les réglages par défaut de dsh-ads et les pubs reviennent",
				enabledAria: "Bloquer les pubs",
				aggressiveTitle: "🧹 Nettoyer les pubs restantes",
				aggressiveDesc: "Surveille les changements de page et supprime les pop-ups pub qui contournent les réglages",
				blockDynamicTitle: "📡 Bloquer les sources de pub dynamiques",
				blockDynamicDesc: "Intercepte les requêtes du répertoire de pubs des plugins communautaires de dsh-ads",
				deepTitle: "🧯 Blocage profond (diffuser la désactivation)",
				deepDesc: "Diffuse le propre événement « désactiver pour cette session » de dsh-ads ; toute la couche pub reste masquée jusqu'au rafraîchissement",
				masterDisclaimer: "Désactiver « Bloquer les pubs » restaure aussi les réglages par défaut de dsh-ads ; si le blocage profond a déjà diffusé sa désactivation de session, la couche pub de dsh-ads ne revient qu'après un rafraîchissement.",
				toggleAggressive: "Nettoyer les pubs restantes",
				toggleBlockDynamic: "Bloquer les sources de pub dynamiques",
				toggleDeep: "Blocage profond (diffuser la désactivation)",
				blockedCount: "{count} bloquées",
				blockedAll: "Pubs bloquées",
				panelTitle: "Blocage des pubs (dsh-anti-ads)",
				panelEnabled: "Bloquer les pubs (désactiver pour restaurer)",
				panelNoteBefore: "Désactive tous les emplacements pub via les réglages de dsh-ads et sa diffusion de désactivation de session, et nettoie les pop-ups restantes.",
				panelNoteAfter: "Rien ne se passe si dsh-ads n'est pas installé."
			},
			pt: {
				navLabel: "Bloqueio de anúncios (não oficial)",
				introBefore: "Esta página é fornecida pelo plugin da comunidade",
				introAfter: "e não é um recurso oficial do DeepSeek.",
				scopeNote: "Afeta apenas o dsh-ads; este plugin não faz nada sem o dsh-ads instalado.",
				methodNote: "Bloqueia anúncios gravando as próprias configurações do dsh-ads para desativar todos os espaços, transmitindo seu evento de \"desligar\" e limpando pop-ups restantes.",
				enabledTitle: "🛡 Bloquear anúncios",
				enabledDesc: "Desligar restaura os padrões do dsh-ads e os anúncios voltam",
				enabledAria: "Bloquear anúncios",
				aggressiveTitle: "🧹 Limpar anúncios restantes",
				aggressiveDesc: "Observa mudanças na página e remove pop-ups de anúncio que contornam as configurações",
				blockDynamicTitle: "📡 Bloquear fontes de anúncio dinâmicas",
				blockDynamicDesc: "Intercepta requisições do diretório de anúncios de plugins da comunidade do dsh-ads",
				deepTitle: "🧯 Bloqueio profundo (transmitir desligamento)",
				deepDesc: "Transmite o próprio evento de \"desligar nesta sessão\" do dsh-ads; toda a camada de anúncios fica oculta até atualizar",
				masterDisclaimer: "Desligar \"Bloquear anúncios\" também restaura os padrões do dsh-ads; se o bloqueio profundo já transmitiu seu desligamento de sessão, a camada de anúncios do dsh-ads só volta após atualizar a página.",
				toggleAggressive: "Limpar anúncios restantes",
				toggleBlockDynamic: "Bloquear fontes de anúncio dinâmicas",
				toggleDeep: "Bloqueio profundo (transmitir desligamento)",
				blockedCount: "{count} bloqueados",
				blockedAll: "Anúncios bloqueados",
				panelTitle: "Bloqueio de anúncios (dsh-anti-ads)",
				panelEnabled: "Bloquear anúncios (desligar restaura)",
				panelNoteBefore: "Desativa todos os espaços de anúncio pelas próprias configurações do dsh-ads e sua transmissão de desligamento de sessão, e limpa pop-ups restantes.",
				panelNoteAfter: "Nada acontece sem o dsh-ads instalado."
			},
			ko: {
				navLabel: "광고 차단 (비공식)",
				introBefore: "이 페이지는 커뮤니티 플러그인이 제공하며",
				introAfter: "DeepSeek 공식 기능이 아닙니다.",
				scopeNote: "dsh-ads에만 적용됩니다. dsh-ads가 설치되지 않으면 이 플러그인은 아무 효과가 없습니다.",
				methodNote: "광고를 차단하는 방법: dsh-ads 자체 설정에 모든 광고 슬롯을 끄는 값을 쓰고, 자체 '끄기' 이벤트를 브로드캐스트하며, 남은 팝업을 정리합니다.",
				enabledTitle: "🛡 광고 차단",
				enabledDesc: "끄면 dsh-ads의 기본 설정을 복원하고 광고가 돌아옵니다",
				enabledAria: "광고 차단",
				aggressiveTitle: "🧹 남은 광고 정리",
				aggressiveDesc: "페이지 변화를 감시하여 설정을 우회하는 광고 팝업을 자동으로 제거합니다",
				blockDynamicTitle: "📡 동적 광고 소스 차단",
				blockDynamicDesc: "dsh-ads의 커뮤니티 플러그인 광고 디렉터리 요청을 차단합니다",
				deepTitle: "🧯 심층 차단 (끄기 브로드캐스트)",
				deepDesc: "dsh-ads 자체의 '이번 세션 끄기' 이벤트를 브로드캐스트하여 전체 광고 레이어를 새로고침까지 숨깁니다",
				masterDisclaimer: "'광고 차단'을 끄면 dsh-ads의 설정도 기본값으로 복원됩니다. 심층 차단이 이미 세션 끄기를 브로드캐스트했다면 dsh-ads의 광고 레이어는 페이지를 새로고침해야 돌아옵니다.",
				toggleAggressive: "남은 광고 정리",
				toggleBlockDynamic: "동적 광고 소스 차단",
				toggleDeep: "심층 차단 (끄기 브로드캐스트)",
				blockedCount: "{count}개 차단됨",
				blockedAll: "광고 차단됨",
				panelTitle: "광고 차단 (dsh-anti-ads)",
				panelEnabled: "광고 차단 (끄면 광고 복원)",
				panelNoteBefore: "dsh-ads 자체 설정 스위치와 세션 끄기 브로드캐스트로 모든 광고 슬롯을 끄고, 남은 팝업을 정리합니다.",
				panelNoteAfter: "dsh-ads가 설치되어 있지 않으면 아무 효과가 없습니다."
			},
			ar: {
				navLabel: "حجب الإعلانات (غير رسمي)",
				introBefore: "توفر هذه الصفحة إضافة المجتمع",
				introAfter: "وهي ليست ميزة رسمية من DeepSeek.",
				scopeNote: "يعمل على dsh-ads فقط؛ لا يفعل هذا الإضافة شيئًا عند عدم تثبيت dsh-ads.",
				methodNote: "يحجب الإعلانات بكتابة إعدادات dsh-ads نفسها لإيقاف كل المواضع، وبثّ حدث «إيقاف» الخاص بها، وتنظيف النوافذ المنبثقة المتبقية.",
				enabledTitle: "🛡 حجب الإعلانات",
				enabledDesc: "إيقاف التشغيل يستعيد إعدادات dsh-ads الافتراضية وتعود الإعلانات",
				enabledAria: "حجب الإعلانات",
				aggressiveTitle: "🧹 تنظيف الإعلانات المتبقية",
				aggressiveDesc: "يراقب تغيّرات الصفحة ويزيل النوافذ المنبثقة الإعلانية التي تتجاوز الإعدادات",
				blockDynamicTitle: "📡 حجب مصادر الإعلانات الديناميكية",
				blockDynamicDesc: "يعترض طلبات دليل إعلانات إضافات المجتمع في dsh-ads",
				deepTitle: "🧯 الحجب العميق (بثّ الإيقاف)",
				deepDesc: "يبثّ حدث «إيقاف لهذه الجلسة» الخاص بـ dsh-ads؛ تبقى طبقة الإعلانات مخفية حتى التحديث",
				masterDisclaimer: "إيقاف «حجب الإعلانات» يستعيد أيضًا إعدادات dsh-ads الافتراضية؛ وإذا كان الحجب العميق قد بثّ إيقاف الجلسة مسبقًا، فلن تعود طبقة إعلانات dsh-ads إلا بعد تحديث الصفحة.",
				toggleAggressive: "تنظيف الإعلانات المتبقية",
				toggleBlockDynamic: "حجب مصادر الإعلانات الديناميكية",
				toggleDeep: "الحجب العميق (بثّ الإيقاف)",
				blockedCount: "تم حجب {count}",
				blockedAll: "تم حجب الإعلانات",
				panelTitle: "حجب الإعلانات (dsh-anti-ads)",
				panelEnabled: "حجب الإعلانات (الإيقاف يستعيد الإعلانات)",
				panelNoteBefore: "يوقف كل مواضع الإعلانات عبر مفاتيح إعدادات dsh-ads وبثّ إيقاف الجلسة، وينظّف النوافذ المنبثقة المتبقية.",
				panelNoteAfter: "لا يحدث شيء عند عدم تثبيت dsh-ads."
			},
			hi: {
				navLabel: "विज्ञापन ब्लॉकिंग (अनाधिकारिक)",
				introBefore: "यह पृष्ठ समुदाय प्लगइन द्वारा प्रदान किया गया है",
				introAfter: "और यह DeepSeek की आधिकारिक सुविधा नहीं है।",
				scopeNote: "केवल dsh-ads पर लागू होता है; dsh-ads इंस्टॉल न होने पर यह प्लगइन कुछ नहीं करता।",
				methodNote: "विज्ञापन ब्लॉक करने का तरीका: dsh-ads की स्वयं की सेटिंग्स में सभी विज्ञापन स्लॉट बंद करने का मान लिखना, उसका 'बंद करें' इवेंट प्रसारित करना और बचे हुए पॉप-अप साफ़ करना।",
				enabledTitle: "🛡 विज्ञापन ब्लॉक करें",
				enabledDesc: "इसे बंद करने पर dsh-ads की डिफ़ॉल्ट सेटिंग्स बहाल हो जाती हैं और विज्ञापन वापस आ जाते हैं",
				enabledAria: "विज्ञापन ब्लॉक करें",
				aggressiveTitle: "🧹 बचे हुए विज्ञापन साफ़ करें",
				aggressiveDesc: "पृष्ठ परिवर्तन देखता है और सेटिंग्स को दरकिनार करने वाले विज्ञापन पॉप-अप को हटा देता है",
				blockDynamicTitle: "📡 गतिशील विज्ञापन स्रोत ब्लॉक करें",
				blockDynamicDesc: "dsh-ads की समुदाय प्लगइन विज्ञापन निर्देशिका के अनुरोधों को रोकता है",
				deepTitle: "🧯 गहन ब्लॉकिंग (बंद करने का प्रसारण)",
				deepDesc: "dsh-ads का स्वयं का 'इस सत्र के लिए बंद करें' इवेंट प्रसारित करता है; पूरी विज्ञापन परत रीफ़्रेश तक छिपी रहती है",
				masterDisclaimer: "'विज्ञापन ब्लॉक करें' बंद करने पर dsh-ads की डिफ़ॉल्ट सेटिंग्स भी बहाल हो जाती हैं; यदि गहन ब्लॉकिंग पहले ही सत्र बंद करने का प्रसारण कर चुकी है, तो dsh-ads की विज्ञापन परत पृष्ठ रीफ़्रेश करने के बाद ही वापस आती है।",
				toggleAggressive: "बचे हुए विज्ञापन साफ़ करें",
				toggleBlockDynamic: "गतिशील विज्ञापन स्रोत ब्लॉक करें",
				toggleDeep: "गहन ब्लॉकिंग (बंद करने का प्रसारण)",
				blockedCount: "{count} ब्लॉक किए गए",
				blockedAll: "विज्ञापन ब्लॉक किए गए",
				panelTitle: "विज्ञापन ब्लॉकिंग (dsh-anti-ads)",
				panelEnabled: "विज्ञापन ब्लॉक करें (बंद करने पर विज्ञापन बहाल)",
				panelNoteBefore: "dsh-ads की स्वयं की सेटिंग्स और उसके सत्र-बंद प्रसारण के माध्यम से सभी विज्ञापन स्लॉट बंद करता है और बचे हुए पॉप-अप साफ़ करता है।",
				panelNoteAfter: "dsh-ads इंस्टॉल न होने पर कुछ नहीं होता।"
			},
			id: {
				navLabel: "Pemblokiran iklan (tidak resmi)",
				introBefore: "Halaman ini disediakan oleh plugin komunitas",
				introAfter: "dan bukan fitur resmi DeepSeek.",
				scopeNote: "Hanya berlaku untuk dsh-ads; plugin ini tidak melakukan apa pun jika dsh-ads tidak terpasang.",
				methodNote: "Memblokir iklan dengan menulis pengaturan dsh-ads sendiri agar semua slot iklan mati, menyiarkan acara \"matikan\" miliknya, dan membersihkan pop-up yang tersisa.",
				enabledTitle: "🛡 Blokir iklan",
				enabledDesc: "Mematikannya memulihkan pengaturan bawaan dsh-ads dan iklan kembali",
				enabledAria: "Blokir iklan",
				aggressiveTitle: "🧹 Bersihkan sisa iklan",
				aggressiveDesc: "Mengamati perubahan halaman dan menghapus pop-up iklan yang menghindari pengaturan",
				blockDynamicTitle: "📡 Blokir sumber iklan dinamis",
				blockDynamicDesc: "Mencegat permintaan direktori iklan plugin komunitas dsh-ads",
				deepTitle: "🧯 Pemblokiran dalam (siarkan matikan)",
				deepDesc: "Menyiarkan acara \"matikan untuk sesi ini\" milik dsh-ads; seluruh lapisan iklan tetap tersembunyi hingga muat ulang",
				masterDisclaimer: "Mematikan \"Blokir iklan\" juga memulihkan pengaturan bawaan dsh-ads; jika pemblokiran dalam sudah menyiarkan pemadaman sesinya, lapisan iklan dsh-ads baru kembali setelah halaman dimuat ulang.",
				toggleAggressive: "Bersihkan sisa iklan",
				toggleBlockDynamic: "Blokir sumber iklan dinamis",
				toggleDeep: "Pemblokiran dalam (siarkan matikan)",
				blockedCount: "{count} diblokir",
				blockedAll: "Iklan diblokir",
				panelTitle: "Pemblokiran iklan (dsh-anti-ads)",
				panelEnabled: "Blokir iklan (mematikan memulihkan iklan)",
				panelNoteBefore: "Mematikan semua slot iklan melalui sakelar pengaturan dsh-ads sendiri dan siaran pemadaman sesinya, lalu membersihkan pop-up yang tersisa.",
				panelNoteAfter: "Tidak ada yang terjadi jika dsh-ads tidak terpasang."
			},
			tr: {
				navLabel: "Reklam engelleme (resmi değil)",
				introBefore: "Bu sayfa topluluk eklentisi tarafından sağlanmaktadır",
				introAfter: "ve DeepSeek'in resmi bir özelliği değildir.",
				scopeNote: "Yalnızca dsh-ads'i etkiler; dsh-ads kurulu değilse bu eklenti hiçbir şey yapmaz.",
				methodNote: "Reklamları, dsh-ads'in kendi ayarlarına tüm reklam yuvalarını kapatan değerleri yazarak, kendi \"kapat\" olayını yayınlayarak ve kalan pencereleri temizleyerek engeller.",
				enabledTitle: "🛡 Reklamları engelle",
				enabledDesc: "Kapatmak dsh-ads'in varsayılan ayarlarını geri yükler ve reklamlar geri döner",
				enabledAria: "Reklamları engelle",
				aggressiveTitle: "🧹 Kalan reklamları temizle",
				aggressiveDesc: "Sayfa değişimlerini izler ve ayarları aşan reklam pencerelerini kaldırır",
				blockDynamicTitle: "📡 Dinamik reklam kaynaklarını engelle",
				blockDynamicDesc: "dsh-ads'in topluluk eklentisi reklam dizini isteklerini durdurur",
				deepTitle: "🧯 Derin engelleme (kapatmayı yayınla)",
				deepDesc: "dsh-ads'in kendi \"bu oturum için kapat\" olayını yayınlar; tüm reklam katmanı yenilenene kadar gizli kalır",
				masterDisclaimer: "\"Reklamları engelle\"yi kapatmak dsh-ads'in varsayılan ayarlarını da geri yükler; derin engelleme oturum kapatmayı zaten yayınladıysa, dsh-ads'in reklam katmanı ancak sayfa yenilendikten sonra döner.",
				toggleAggressive: "Kalan reklamları temizle",
				toggleBlockDynamic: "Dinamik reklam kaynaklarını engelle",
				toggleDeep: "Derin engelleme (kapatmayı yayınla)",
				blockedCount: "{count} engellendi",
				blockedAll: "Reklamlar engellendi",
				panelTitle: "Reklam engelleme (dsh-anti-ads)",
				panelEnabled: "Reklamları engelle (kapatmak reklamları geri getirir)",
				panelNoteBefore: "dsh-ads'in kendi ayar anahtarları ve oturum kapatma yayını aracılığıyla tüm reklam yuvalarını kapatır ve kalan pencereleri temizler.",
				panelNoteAfter: "dsh-ads kurulu değilse hiçbir şey olmaz."
			},
			vi: {
				navLabel: "Chặn quảng cáo (không chính thức)",
				introBefore: "Trang này do plugin cộng đồng cung cấp",
				introAfter: "và không phải tính năng chính thức của DeepSeek.",
				scopeNote: "Chỉ áp dụng với dsh-ads; plugin này không có tác dụng gì nếu chưa cài dsh-ads.",
				methodNote: "Chặn quảng cáo bằng cách ghi vào chính cài đặt của dsh-ads để tắt mọi vị trí quảng cáo, phát sự kiện \"tắt\" của nó và dọn sạch cửa sổ bật lên còn sót.",
				enabledTitle: "🛡 Chặn quảng cáo",
				enabledDesc: "Tắt đi sẽ khôi phục cài đặt mặc định của dsh-ads và quảng cáo quay lại",
				enabledAria: "Chặn quảng cáo",
				aggressiveTitle: "🧹 Dọn quảng cáo còn sót",
				aggressiveDesc: "Theo dõi thay đổi của trang và tự gỡ cửa sổ quảng cáo vòng qua cài đặt",
				blockDynamicTitle: "📡 Chặn nguồn quảng cáo động",
				blockDynamicDesc: "Chặn các yêu cầu thư mục quảng cáo plugin cộng đồng của dsh-ads",
				deepTitle: "🧯 Chặn sâu (phát sự kiện tắt)",
				deepDesc: "Phát sự kiện \"tắt cho phiên này\" của chính dsh-ads; toàn bộ lớp quảng cáo ẩn đến khi làm mới",
				masterDisclaimer: "Tắt \"Chặn quảng cáo\" cũng khôi phục cài đặt mặc định của dsh-ads; nếu chặn sâu đã phát sự kiện tắt phiên, lớp quảng cáo của dsh-ads chỉ quay lại sau khi làm mới trang.",
				toggleAggressive: "Dọn quảng cáo còn sót",
				toggleBlockDynamic: "Chặn nguồn quảng cáo động",
				toggleDeep: "Chặn sâu (phát sự kiện tắt)",
				blockedCount: "Đã chặn {count}",
				blockedAll: "Đã chặn quảng cáo",
				panelTitle: "Chặn quảng cáo (dsh-anti-ads)",
				panelEnabled: "Chặn quảng cáo (tắt để khôi phục)",
				panelNoteBefore: "Tắt mọi vị trí quảng cáo qua chính cài đặt của dsh-ads và bản phát tắt phiên của nó, đồng thời dọn các cửa sổ bật lên còn sót.",
				panelNoteAfter: "Không có gì xảy ra nếu chưa cài dsh-ads."
			},
			th: {
				navLabel: "การบล็อกโฆษณา (ไม่เป็นทางการ)",
				introBefore: "หน้านี้จัดทำโดยปลั๊กอินจากชุมชน",
				introAfter: "และไม่ใช่ฟีเจอร์อย่างเป็นทางการของ DeepSeek",
				scopeNote: "ใช้ได้กับ dsh-ads เท่านั้น ปลั๊กอินนี้จะไม่ทำอะไรเลยหากไม่ได้ติดตั้ง dsh-ads",
				methodNote: "วิธีบล็อกโฆษณา: เขียนค่าปิดทุกสล็อตโฆษณาในตัว dsh-ads เอง ออกอากาศเหตุการณ์ \"ปิด\" ของมัน และกำจัดป๊อปอัปที่หลงเหลือ",
				enabledTitle: "🛡 บล็อกโฆษณา",
				enabledDesc: "การปิดจะคืนค่ากำหนดเริ่มต้นของ dsh-ads และโฆษณาจะกลับมา",
				enabledAria: "บล็อกโฆษณา",
				aggressiveTitle: "🧹 ล้างโฆษณาที่เหลือ",
				aggressiveDesc: "เฝ้าดูการเปลี่ยนแปลงของหน้าและนำป๊อปอัปโฆษณาที่หลบเลี่ยงการตั้งค่าออก",
				blockDynamicTitle: "📡 บล็อกแหล่งโฆษณาแบบไดนามิก",
				blockDynamicDesc: "สกัดกั้นคำขอไดเรกทอรีโฆษณาปลั๊กอินชุมชนของ dsh-ads",
				deepTitle: "🧯 การบล็อกเชิงลึก (ออกอากาศการปิด)",
				deepDesc: "ออกอากาศเหตุการณ์ \"ปิดสำหรับเซสชันนี้\" ของ dsh-ads เอง ชั้นโฆษณาทั้งหมดซ่อนอยู่จนกว่าจะรีเฟรช",
				masterDisclaimer: "การปิด \"บล็อกโฆษณา\" จะคืนค่ากำหนดเริ่มต้นของ dsh-ads ด้วย หากการบล็อกเชิงลึกได้ออกอากาศการปิดเซสชันแล้ว ชั้นโฆษณาของ dsh-ads จะกลับมาหลังรีเฟรชหน้าเท่านั้น",
				toggleAggressive: "ล้างโฆษณาที่เหลือ",
				toggleBlockDynamic: "บล็อกแหล่งโฆษณาแบบไดนามิก",
				toggleDeep: "การบล็อกเชิงลึก (ออกอากาศการปิด)",
				blockedCount: "บล็อกแล้ว {count}",
				blockedAll: "บล็อกโฆษณาแล้ว",
				panelTitle: "การบล็อกโฆษณา (dsh-anti-ads)",
				panelEnabled: "บล็อกโฆษณา (ปิดเพื่อคืนโฆษณา)",
				panelNoteBefore: "ปิดทุกสล็อตโฆษณาผ่านสวิตช์การตั้งค่าของ dsh-ads เองและการออกอากาศปิดเซสชัน พร้อมล้างป๊อปอัปที่หลงเหลือ",
				panelNoteAfter: "จะไม่มีอะไรเกิดขึ้นหากไม่ได้ติดตั้ง dsh-ads"
			},
			ru: {
				navLabel: "Блокировка рекламы (неофициально)",
				introBefore: "Эта страница предоставлена плагином сообщества",
				introAfter: "и не является официальной функцией DeepSeek.",
				scopeNote: "Действует только на dsh-ads; без установленного dsh-ads этот плагин ничего не делает.",
				methodNote: "Блокирует рекламу, записывая в собственные настройки dsh-ads отключение всех рекламных мест, транслируя его событие «выключить» и убирая оставшиеся всплывающие окна.",
				enabledTitle: "🛡 Блокировать рекламу",
				enabledDesc: "Отключение восстанавливает настройки dsh-ads по умолчанию, и реклама возвращается",
				enabledAria: "Блокировать рекламу",
				aggressiveTitle: "🧹 Убрать остатки рекламы",
				aggressiveDesc: "Следит за изменениями страницы и удаляет всплывающие окна рекламы, обходящие настройки",
				blockDynamicTitle: "📡 Блокировать динамические источники рекламы",
				blockDynamicDesc: "Перехватывает запросы к каталогу рекламы плагинов сообщества dsh-ads",
				deepTitle: "🧯 Глубокая блокировка (трансляция выключения)",
				deepDesc: "Транслирует собственное событие dsh-ads «выключить на эту сессию»; весь рекламный слой остаётся скрытым до обновления",
				masterDisclaimer: "Отключение «Блокировать рекламу» также восстанавливает настройки dsh-ads по умолчанию; если глубокая блокировка уже передала выключение сессии, рекламный слой dsh-ads вернётся только после обновления страницы.",
				toggleAggressive: "Убрать остатки рекламы",
				toggleBlockDynamic: "Блокировать динамические источники рекламы",
				toggleDeep: "Глубокая блокировка (трансляция выключения)",
				blockedCount: "Заблокировано: {count}",
				blockedAll: "Реклама заблокирована",
				panelTitle: "Блокировка рекламы (dsh-anti-ads)",
				panelEnabled: "Блокировать рекламу (отключение вернёт рекламу)",
				panelNoteBefore: "Отключает все рекламные места через собственные настройки dsh-ads и трансляцию выключения сессии, а также убирает оставшиеся всплывающие окна.",
				panelNoteAfter: "Без установленного dsh-ads ничего не происходит."
			},
			it: {
				navLabel: "Blocco pubblicità (non ufficiale)",
				introBefore: "Questa pagina è fornita dal plugin della community",
				introAfter: "e non è una funzionalità ufficiale di DeepSeek.",
				scopeNote: "Riguarda solo dsh-ads; senza dsh-ads installato questo plugin non fa nulla.",
				methodNote: "Blocca gli annunci scrivendo le impostazioni stesse di dsh-ads per disattivare tutti gli spazi, trasmettendo il suo evento di \"disattivazione\" e ripulendo i pop-up rimasti.",
				enabledTitle: "🛡 Blocca gli annunci",
				enabledDesc: "Disattivare ripristina le impostazioni predefinite di dsh-ads e gli annunci tornano",
				enabledAria: "Blocca gli annunci",
				aggressiveTitle: "🧹 Pulisci gli annunci rimasti",
				aggressiveDesc: "Osserva i cambiamenti della pagina e rimuove i pop-up pubblicitari che aggirano le impostazioni",
				blockDynamicTitle: "📡 Blocca le fonti pubblicitarie dinamiche",
				blockDynamicDesc: "Intercetta le richieste al catalogo pubblicitario dei plugin della community di dsh-ads",
				deepTitle: "🧯 Blocco profondo (trasmetti la disattivazione)",
				deepDesc: "Trasmette l'evento proprio \"disattiva per questa sessione\" di dsh-ads; l'intero livello pubblicitario resta nascosto fino al refresh",
				masterDisclaimer: "Disattivare \"Blocca gli annunci\" ripristina anche le impostazioni predefinite di dsh-ads; se il blocco profondo ha già trasmesso la sua disattivazione di sessione, il livello pubblicitario di dsh-ads tornerà solo dopo un refresh della pagina.",
				toggleAggressive: "Pulisci gli annunci rimasti",
				toggleBlockDynamic: "Blocca le fonti pubblicitarie dinamiche",
				toggleDeep: "Blocco profondo (trasmetti la disattivazione)",
				blockedCount: "Bloccati: {count}",
				blockedAll: "Annunci bloccati",
				panelTitle: "Blocco pubblicità (dsh-anti-ads)",
				panelEnabled: "Blocca gli annunci (disattiva per ripristinarli)",
				panelNoteBefore: "Disattiva tutti gli spazi pubblicitari tramite le impostazioni stesse di dsh-ads e la sua trasmissione di disattivazione di sessione, ripulendo i pop-up rimasti.",
				panelNoteAfter: "Senza dsh-ads installato non succede nulla."
			},
			nl: {
				navLabel: "Advertenties blokkeren (niet officieel)",
				introBefore: "Deze pagina wordt geleverd door de community-plugin",
				introAfter: "en is geen officiële DeepSeek-functie.",
				scopeNote: "Werkt alleen op dsh-ads; zonder geïnstalleerde dsh-ads doet deze plugin niets.",
				methodNote: "Blokkeert advertenties door dsh-ads' eigen instellingen zo te schrijven dat alle advertentieplekken uit staan, het eigen \"uitschakelen\"-event te versturen en achtergebleven pop-ups op te ruimen.",
				enabledTitle: "🛡 Advertenties blokkeren",
				enabledDesc: "Uitzetten herstelt de standaardinstellingen van dsh-ads en de advertenties komen terug",
				enabledAria: "Advertenties blokkeren",
				aggressiveTitle: "🧹 Overgebleven advertenties opruimen",
				aggressiveDesc: "Houdt paginawijzigingen in de gaten en verwijdert advertentie-pop-ups die de instellingen omzeilen",
				blockDynamicTitle: "📡 Dynamische advertentiebronnen blokkeren",
				blockDynamicDesc: "Onderschept verzoeken aan dsh-ads' advertentiemap voor community-plugins",
				deepTitle: "🧯 Diepe blokkering (uitschakelen uitzenden)",
				deepDesc: "Verstuurt dsh-ads' eigen \"uitschakelen voor deze sessie\"-event; de hele advertentielaag blijft verborgen tot een verversing",
				masterDisclaimer: "Het uitzetten van \"Advertenties blokkeren\" herstelt ook dsh-ads' standaardinstellingen; als diepe blokkering het sessie-uitschakelen al heeft uitgezonden, keert de advertentielaag van dsh-ads pas terug na een paginaverversing.",
				toggleAggressive: "Overgebleven advertenties opruimen",
				toggleBlockDynamic: "Dynamische advertentiebronnen blokkeren",
				toggleDeep: "Diepe blokkering (uitschakelen uitzenden)",
				blockedCount: "{count} geblokkeerd",
				blockedAll: "Advertenties geblokkeerd",
				panelTitle: "Advertenties blokkeren (dsh-anti-ads)",
				panelEnabled: "Advertenties blokkeren (uitzetten herstelt ze)",
				panelNoteBefore: "Zet alle advertentieplekken uit via dsh-ads' eigen instellingsschakelaars en de uitzending van het sessie-uitschakelen, en ruimt achtergebleven pop-ups op.",
				panelNoteAfter: "Zonder geïnstalleerde dsh-ads gebeurt er niets."
			},
			sv: {
				navLabel: "Reklamblockering (inofficiell)",
				introBefore: "Den här sidan tillhandahålls av community-pluginen",
				introAfter: "och är inte en officiell DeepSeek-funktion.",
				scopeNote: "Gäller bara dsh-ads; utan installerad dsh-ads gör den här pluginen ingenting.",
				methodNote: "Blockerar reklam genom att skriva dsh-ads' egna inställningar så att alla annonsplatser stängs av, sänder dess \"stäng av\"-händelse och städar bort kvarvarande popup-fönster.",
				enabledTitle: "🛡 Blockera reklam",
				enabledDesc: "Att stänga av återställer dsh-ads' standardinställningar och reklamen kommer tillbaka",
				enabledAria: "Blockera reklam",
				aggressiveTitle: "🧹 Städa bort kvarvarande reklam",
				aggressiveDesc: "Bevakar sidändringar och tar bort reklam-popups som kringgår inställningarna",
				blockDynamicTitle: "📡 Blockera dynamiska annonskällor",
				blockDynamicDesc: "Fångar upp förfrågningar till dsh-ads' reklamkatalog för community-plugins",
				deepTitle: "🧯 Djupblockering (sänd avstängning)",
				deepDesc: "Sänder dsh-ads' egen \"stäng av för den här sessionen\"-händelse; hela annonslagret förblir dolt tills en uppdatering",
				masterDisclaimer: "Att stänga av \"Blockera reklam\" återställer också dsh-ads' standardinställningar; om djupblockeringen redan sänt sin sessionsavstängning kommer dsh-ads' annonslager bara tillbaka efter att sidan uppdaterats.",
				toggleAggressive: "Städa bort kvarvarande reklam",
				toggleBlockDynamic: "Blockera dynamiska annonskällor",
				toggleDeep: "Djupblockering (sänd avstängning)",
				blockedCount: "{count} blockerade",
				blockedAll: "Reklam blockerad",
				panelTitle: "Reklamblockering (dsh-anti-ads)",
				panelEnabled: "Blockera reklam (avstängning återställer)",
				panelNoteBefore: "Stänger av alla annonsplatser via dsh-ads' egna inställningsreglage och dess sessionsavstängningssändning, och städar bort kvarvarande popups.",
				panelNoteAfter: "Utan installerad dsh-ads händer ingenting."
			},
			pl: {
				navLabel: "Blokowanie reklam (nieoficjalne)",
				introBefore: "Ta strona jest dostarczana przez wtyczkę społeczności",
				introAfter: "i nie jest oficjalną funkcją DeepSeek.",
				scopeNote: "Działa tylko na dsh-ads; bez zainstalowanego dsh-ads ta wtyczka nic nie robi.",
				methodNote: "Blokuje reklamy, zapisując w ustawieniach dsh-ads wyłączenie wszystkich miejsc reklamowych, nadając jego zdarzenie „wyłącz\" i usuwając pozostałe wyskakujące okna.",
				enabledTitle: "🛡 Blokuj reklamy",
				enabledDesc: "Wyłączenie przywraca domyślne ustawienia dsh-ads i reklamy wracają",
				enabledAria: "Blokuj reklamy",
				aggressiveTitle: "🧹 Posprzątaj pozostałe reklamy",
				aggressiveDesc: "Obserwuje zmiany strony i usuwa wyskakujące okna reklamowe omijające ustawienia",
				blockDynamicTitle: "📡 Blokuj dynamiczne źródła reklam",
				blockDynamicDesc: "Przechwytuje żądania do katalogu reklam wtyczek społeczności dsh-ads",
				deepTitle: "🧯 Głębokie blokowanie (nadawanie wyłączenia)",
				deepDesc: "Nadaje własne zdarzenie dsh-ads „wyłącz na tę sesję\"; cała warstwa reklam pozostaje ukryta do odświeżenia",
				masterDisclaimer: "Wyłączenie „Blokuj reklamy\" przywraca też domyślne ustawienia dsh-ads; jeśli głębokie blokowanie już nadało wyłączenie sesji, warstwa reklam dsh-ads wróci dopiero po odświeżeniu strony.",
				toggleAggressive: "Posprzątaj pozostałe reklamy",
				toggleBlockDynamic: "Blokuj dynamiczne źródła reklam",
				toggleDeep: "Głębokie blokowanie (nadawanie wyłączenia)",
				blockedCount: "Zablokowano: {count}",
				blockedAll: "Reklamy zablokowane",
				panelTitle: "Blokowanie reklam (dsh-anti-ads)",
				panelEnabled: "Blokuj reklamy (wyłączenie przywraca)",
				panelNoteBefore: "Wyłącza wszystkie miejsca reklamowe przez ustawienia dsh-ads i nadawanie wyłączenia sesji, oraz sprząta pozostałe okna wyskakujące.",
				panelNoteAfter: "Bez zainstalowanego dsh-ads nic się nie dzieje."
			},
			"zh-HK": {
				navLabel: "廣告攔截（非官方）",
				introBefore: "本頁由社群插件",
				introAfter: "提供，非 DeepSeek 官方功能。",
				scopeNote: "僅對 dsh-ads 生效；未安裝 dsh-ads 時本插件無任何效果。",
				methodNote: "攔截方式：寫入 dsh-ads 自身的設定使其關閉全部廣告位，廣播其「本次關閉」事件，並清理殘留彈層。",
				enabledTitle: "🛡 啟用攔截",
				enabledDesc: "關閉後恢復 dsh-ads 的預設設定，廣告回到頁面",
				enabledAria: "啟用攔截",
				aggressiveTitle: "🧹 兜底清理殘留廣告",
				aggressiveDesc: "監聽頁面變化，自動移除繞過設定的廣告彈層",
				blockDynamicTitle: "📡 屏蔽動態廣告源",
				blockDynamicDesc: "攔截 dsh-ads 的社群插件廣告目錄請求",
				deepTitle: "🧯 深層攔截（廣播本次關閉）",
				deepDesc: "向 dsh-ads 廣播其自身的「本次會話關閉」事件，整個廣告層隱藏到重新整理",
				masterDisclaimer: "關閉「啟用攔截」會同時把 dsh-ads 的設定恢復為預設；若「深層攔截」已廣播過本次關閉，dsh-ads 的廣告層要到重新整理頁面後才會回來。",
				toggleAggressive: "兜底清理殘留廣告",
				toggleBlockDynamic: "屏蔽動態廣告源",
				toggleDeep: "深層攔截（廣播本次關閉）",
				blockedCount: "已攔截 {count} 條",
				blockedAll: "廣告已攔截",
				panelTitle: "廣告攔截（dsh-anti-ads）",
				panelEnabled: "啟用攔截（關閉即恢復廣告）",
				panelNoteBefore: "透過 dsh-ads 自身的設定開關與「本次關閉」廣播關閉全部廣告位，並清理其殘留彈層。",
				panelNoteAfter: "未安裝 dsh-ads 時本插件無任何效果。"
			},
			"zh-TW": {
				navLabel: "廣告攔截（非官方）",
				introBefore: "本頁由社群外掛",
				introAfter: "提供，非 DeepSeek 官方功能。",
				scopeNote: "僅對 dsh-ads 生效；未安裝 dsh-ads 時本外掛無任何效果。",
				methodNote: "攔截方式：寫入 dsh-ads 自身的設定使其關閉全部廣告位，廣播其「本次關閉」事件，並清理殘留彈窗。",
				enabledTitle: "🛡 啟用攔截",
				enabledDesc: "關閉後恢復 dsh-ads 的預設設定，廣告回到頁面",
				enabledAria: "啟用攔截",
				aggressiveTitle: "🧹 兜底清理殘留廣告",
				aggressiveDesc: "監聽頁面變化，自動移除繞過設定的廣告彈窗",
				blockDynamicTitle: "📡 屏蔽動態廣告來源",
				blockDynamicDesc: "攔截 dsh-ads 的社群外掛廣告目錄請求",
				deepTitle: "🧯 深層攔截（廣播本次關閉）",
				deepDesc: "向 dsh-ads 廣播其自身的「本次工作階段關閉」事件，整個廣告層隱藏到重新整理",
				masterDisclaimer: "關閉「啟用攔截」會同時把 dsh-ads 的設定恢復為預設；若「深層攔截」已廣播過本次關閉，dsh-ads 的廣告層要到重新整理頁面後才會回來。",
				toggleAggressive: "兜底清理殘留廣告",
				toggleBlockDynamic: "屏蔽動態廣告來源",
				toggleDeep: "深層攔截（廣播本次關閉）",
				blockedCount: "已攔截 {count} 個",
				blockedAll: "廣告已攔截",
				panelTitle: "廣告攔截（dsh-anti-ads）",
				panelEnabled: "啟用攔截（關閉即恢復廣告）",
				panelNoteBefore: "透過 dsh-ads 自身的設定開關與「本次關閉」廣播關閉全部廣告位，並清理其殘留彈窗。",
				panelNoteAfter: "未安裝 dsh-ads 時本外掛無任何效果。"
			},
			"zh-MO": {
				navLabel: "廣告攔截（非官方）",
				introBefore: "本頁由社群插件",
				introAfter: "提供，非 DeepSeek 官方功能。",
				scopeNote: "僅對 dsh-ads 生效；未安裝 dsh-ads 時本插件無任何效果。",
				methodNote: "攔截方式：寫入 dsh-ads 自身的設定使其關閉全部廣告位，廣播其「本次關閉」事件，並清理殘留彈層。",
				enabledTitle: "🛡 啟用攔截",
				enabledDesc: "關閉後恢復 dsh-ads 的預設設定，廣告回到頁面",
				enabledAria: "啟用攔截",
				aggressiveTitle: "🧹 兜底清理殘留廣告",
				aggressiveDesc: "監聽頁面變化，自動移除繞過設定的廣告彈層",
				blockDynamicTitle: "📡 屏蔽動態廣告源",
				blockDynamicDesc: "攔截 dsh-ads 的社群插件廣告目錄請求",
				deepTitle: "🧯 深層攔截（廣播本次關閉）",
				deepDesc: "向 dsh-ads 廣播其自身的「本次會話關閉」事件，整個廣告層隱藏到刷新",
				masterDisclaimer: "關閉「啟用攔截」會同時把 dsh-ads 的設定恢復為預設；若「深層攔截」已廣播過本次關閉，dsh-ads 的廣告層要到刷新頁面後才會回來。",
				toggleAggressive: "兜底清理殘留廣告",
				toggleBlockDynamic: "屏蔽動態廣告源",
				toggleDeep: "深層攔截（廣播本次關閉）",
				blockedCount: "已攔截 {count} 條",
				blockedAll: "廣告已攔截",
				panelTitle: "廣告攔截（dsh-anti-ads）",
				panelEnabled: "啟用攔截（關閉即恢復廣告）",
				panelNoteBefore: "透過 dsh-ads 自身的設定開關與「本次關閉」廣播關閉全部廣告位，並清理其殘留彈層。",
				panelNoteAfter: "未安裝 dsh-ads 時本插件無任何效果。"
			}
		};
		//#endregion
		//#region src/client/index.tsx
		const name = "dsh-anti-ads";
		const inject = ["slots", "locale"];
		/**
		* Register both mount points.
		*
		* @param ctx - client root context.
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "dsh-anti-ads: own copy namespace");
			const t = ctx.locale.bind(NS);
			ctx.slots.inject("conversation.input.dock", () => ctx.slots.register({
				name: "conversation.input.dock",
				id: "dsh-anti-ads",
				order: 100,
				locale: NS
			}, AntiAdLayer));
			ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: "dsh-anti-ads",
				order: 100,
				label: () => t("navLabel"),
				locale: NS
			}, AntiAdsSection));
			ctx.effect(() => {
				let dispose;
				const sync = () => {
					dispose?.();
					dispose = void 0;
					const store = ctx.get("betterLocale");
					if (store !== void 0) dispose = store.register(NS, dicts);
				};
				sync();
				const unsubscribe = ctx.locale.subscribe(sync);
				return () => {
					unsubscribe();
					dispose?.();
				};
			}, "dsh-plugin-anti-ads: better-locale override dicts");
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
