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
		* @returns a portal carrying the badge and panel, or null when suppressed.
		*/
		function AntiAdLayer() {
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
					}), scrubbed > 0 ? `已拦截 ${scrubbed} 条` : "广告已拦截"]
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: panelStyle,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: panelHeadStyle,
							children: "广告拦截（dsh-anti-ads）"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: enabled,
							label: "启用拦截（关闭即恢复广告）",
							onClick: () => setter({ enabled: false })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: aggressive,
							label: "兜底清理残留广告",
							onClick: () => setter({ aggressive: !aggressive })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: blockDynamic,
							label: "屏蔽动态广告源",
							onClick: () => setter({ blockDynamic: !blockDynamic })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
							checked: deep,
							label: "深层拦截（广播本次关闭）",
							onClick: () => setter({ deep: !deep })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: noteStyle,
							children: "通过 dsh-ads 自身的设置开关与「本次关闭」广播关闭全部广告位，并清理其残留弹层。 未安装 dsh-ads 时本插件无任何效果。"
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
		* @returns the section content column.
		*/
		function AntiAdsSection() {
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
							"本页由社区插件",
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
								href: REPO_URL,
								target: "_blank",
								rel: "noreferrer noopener",
								style: linkStyle,
								children: "@huanlin/dsh-plugin-anti-ads"
							}),
							" ",
							"提供，非 DeepSeek 官方功能。"
						] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: { marginTop: 2 },
							children: "仅对 dsh-ads 生效；未安装 dsh-ads 时本插件无任何效果。"
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							...blurbStyle,
							marginBottom: 6,
							opacity: .6
						},
						children: "拦截方式：写入 dsh-ads 自身的设置使其关闭全部广告位，广播其「本次关闭」事件，并清理残留弹层。"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: "🛡 启用拦截"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: "关闭后恢复 dsh-ads 的默认设置，广告回到页面"
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.enabled,
							label: "启用拦截",
							onToggle: () => set({ enabled: !settings.enabled })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: "🧹 兜底清理残留广告"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: "监听页面变化，自动移除绕过设置的广告弹层"
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.aggressive,
							label: "兜底清理残留广告",
							onToggle: () => set({ aggressive: !settings.aggressive })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: "📡 屏蔽动态广告源"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: "拦截 dsh-ads 的社区插件广告目录请求"
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.blockDynamic,
							label: "屏蔽动态广告源",
							onToggle: () => set({ blockDynamic: !settings.blockDynamic })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: labelStyle,
							children: "🧯 深层拦截（广播本次关闭）"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: blurbStyle,
							children: "向 dsh-ads 广播其自身的「本次会话关闭」事件，整个广告层隐藏到刷新"
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Toggle, {
							on: settings.deep,
							label: "深层拦截（广播本次关闭）",
							onToggle: () => set({ deep: !settings.deep })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: {
							...blurbStyle,
							marginTop: 18
						},
						children: "关闭「启用拦截」会同时把 dsh-ads 的设置恢复为默认；若「深层拦截」已广播过本次关闭，dsh-ads 的广告层要到刷新页面后才会回来。"
					})
				]
			});
		}
		//#endregion
		//#region src/client/index.tsx
		const name = "dsh-anti-ads";
		const inject = ["slots"];
		/**
		* Register both mount points.
		*
		* @param ctx - client root context.
		*/
		function apply(ctx) {
			ctx.slots.inject("conversation.input.dock", () => ctx.slots.register({
				name: "conversation.input.dock",
				id: "dsh-anti-ads",
				order: 100
			}, AntiAdLayer));
			ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: "dsh-anti-ads",
				order: 100,
				label: () => "广告拦截（非官方）"
			}, AntiAdsSection));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
