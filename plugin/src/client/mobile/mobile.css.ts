/**
 * Phone layer stylesheet (R06C4C: injected ONLY when the device classifier
 * says phone — tablets/desktops/narrow desktop windows never receive it and
 * keep the DSH native UI byte-for-byte untouched).
 *
 * Portions adapted from the MIT-licensed dsh-web-mobile project
 * (https://github.com/dsh-web-mobile, © its authors), specifically
 * `src/client/styles/layout.css.ts`. The MIT license text is preserved in
 * `NOTICE` inside this repository and the adapted fragments are listed in the
 * R04 report (section "License attribution"). Adaptations:
 *   - the marker attribute is `data-dsh-remote-mobile` (this plugin's own)
 *   - only the rules this plugin needs are kept (no aionui / git graph /
 *     stats / usage plugins), so future DSH DOM upgrades have a small
 *     maintenance surface
 *   - structural anchors only: DSH's own attributes (`data-side`,
 *     `data-phase`, `aria-modal`) and class-suffix selectors; nothing depends
 *     on third-party plugin DOM.
 *
 * Once installed (phone devices only), the layout rules key off the
 * < 1024px viewport: every real phone viewport is below it. The
 * 768–1023px block below originally accommodated TABLETS; under the final
 * R06C4C rule tablets never receive this stylesheet, so that block now only
 * affects wide / landscape PHONES (centered sheets instead of edge-to-edge).
 */

export const MOBILE_CSS = `/* ---------- dsh-remote-web-gateway: mobile-only layer (< 1024px) ---------- */

@media (max-width: 1023px) {
  /* Phone chrome: keep pan/pinch zoom, kill double-tap zoom and the 300ms
     tap delay. Safe-area pushes content below the status bar / notch. */
  html,
  body {
    touch-action: manipulation !important;
  }

  /* --- Sidebar becomes a left drawer ---
     The frame is found by the overlay effect ([data-dsh-remote-mobile]);
     the first grid child is DSH's sidebar column. Closed: fully off-screen
     (translateX(-110%)). Open (frame WITHOUT data-sidebar-collapsed):
     transform:none so fixed-position descendants stay viewport-anchored. */
  [data-dsh-remote-mobile="frame"] {
    position: relative !important;
    grid-template-columns: minmax(0, 1fr) 0 0 !important;
    padding-top: env(safe-area-inset-top, 0px) !important;
  }

  [data-dsh-remote-mobile="frame"] > :first-child {
    position: absolute !important;
    inset: 0 auto 0 0 !important;
    width: max-content !important;
    max-width: 92vw !important;
    z-index: 40 !important;
    transform: translateX(-110%);
    transition: transform .28s var(--ds-ease-in-out, ease-in-out);
    background: var(--dsw-alias-bg-layer-1, #ffffff);
    padding-top: env(safe-area-inset-top, 0px) !important;
    border-right: none !important;
    overflow-y: auto !important;
  }

  [data-dsh-remote-mobile="frame"]:not([data-sidebar-collapsed]) > :first-child {
    transform: none !important;
  }

  /* Drag handles are useless on touch and would float over the drawer. */
  [data-side="sidebar"],
  [data-side="details"] {
    display: none !important;
  }

  /* --- Floating open button + backdrop (rendered by the overlay) --- */
  [data-dsh-remote-mobile="fab"] {
    position: fixed !important;
    right: 16px !important;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 16px) !important;
    z-index: 45 !important;
    width: 48px !important;
    height: 48px !important;
    min-height: 48px !important;
    border-radius: 50% !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border: none !important;
    background: var(--dsw-alias-button-floating-fill, #ffffff) !important;
    color: var(--dsw-alias-label-primary, inherit) !important;
    box-shadow: 0 2px 12px rgba(0, 0, 0, .25) !important;
    -webkit-tap-highlight-color: transparent !important;
  }

  [data-dsh-remote-mobile="backdrop"] {
    position: fixed !important;
    inset: 0 !important;
    z-index: 39 !important;
    background: rgba(0, 0, 0, .35) !important;
    border: none !important;
    animation: dsh-remote-mobile-fade .18s var(--ds-ease-out, ease-in-out);
  }

  @media (prefers-reduced-motion: reduce) {
    [data-dsh-remote-mobile="backdrop"] {
      animation: none !important;
    }
    [data-dsh-remote-mobile="frame"] > :first-child {
      transition: none !important;
    }
  }

  /* --- Conversation text on mobile ---
     Trim the side gutters, shrink the type a notch, remove desktop
     scrollbar-gutter (touch scrolling), keep actions inside the message. */
  [data-phase] [class$="_scrollBody"] {
    scrollbar-gutter: auto !important;
    scrollbar-width: none !important;
  }
  [data-phase] [class$="_scrollBody"]::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
  [data-phase] [class$="_actions"] {
    overflow: hidden !important;
  }
  [data-phase] [class$="_actions"] [class$="_timeEnd"] {
    flex: 0 1 auto !important;
    min-width: 0 !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
  }
  [data-phase] [class$="_scroll"]:has(p) {
    padding-left: 20px !important;
    padding-right: 20px !important;
    font-size: 15px !important;
  }
  [data-phase] [class$="_scroll"]:has(p) p,
  [data-phase] [class$="_scroll"]:has(p) li,
  [data-phase] [class$="_scroll"]:has(p) [class*="_text_"] {
    font-size: 15px !important;
  }

  /* Markdown tables fill the message column; a truly wide cell scrolls
     inside the wrapper instead of overflowing the viewport. */
  [data-phase] table {
    width: 100% !important;
    max-width: 100% !important;
  }
  [data-phase] th,
  [data-phase] td {
    max-width: none !important;
    min-width: 0 !important;
  }

  /* User bubbles fill the message column on phones. */
  [data-phase] [class$="_userStack"],
  [data-phase] [class$="_userStack"] [class$="_bubble"] {
    box-sizing: border-box !important;
    width: fit-content !important;
    max-width: 100% !important;
  }

  /* --- Composer bottom row ---
     The permission pill keeps its natural width; the model pill absorbs the
     spare space and ellipsizes the full model id instead of squeezing the
     permission control. Structural anchors only (the card is the element
     containing the textarea). */
  [data-phase] [class*="_card"]:has(textarea) [class$="_row"]:has([class$="_trailing"]) {
    gap: 8px !important;
  }
  [data-phase] [class*="_card"]:has(textarea) [class$="_row"]:has([class$="_trailing"]) > :first-child {
    gap: 8px !important;
  }
  [data-phase] [class*="_card"]:has(textarea) [class$="_row"]:has([class$="_trailing"]) > :first-child > :nth-child(2) {
    flex: 0 0 auto !important;
    gap: 8px !important;
  }
  [data-phase] [class*="_card"]:has(textarea) [class$="_trailing"] {
    flex: 1 1 auto !important;
    gap: 8px !important;
    min-width: 0 !important;
  }
  [data-phase] [class*="_card"]:has(textarea) [class$="_root"]:has(> [class$="_trigger"][aria-haspopup="menu"]) {
    flex: 1 1 auto !important;
    min-width: 0 !important;
  }
  [data-phase] [class*="_card"]:has(textarea) [class$="_root"]:has(> [class$="_trigger"][aria-haspopup="menu"]) > [class$="_trigger"] {
    width: 100% !important;
    max-width: 100% !important;
  }
  [data-phase] [class*="_card"]:has(textarea) [class$="_root"]:has(> [class$="_trigger"][aria-haspopup="menu"]) > [class$="_trigger"] > [class$="_triggerLabel"] {
    flex: 1 1 auto !important;
    min-width: 0 !important;
  }
  /* Center the model menu on the trigger so it never overflows the left edge. */
  [data-phase] [class*="_card"]:has(textarea) [class$="_root"]:has(> [class$="_trigger"]) > [class$="_menu"] {
    left: 50% !important;
    right: auto !important;
    transform: translateX(-50%) !important;
  }

  /* --- Session header ---
     Cap the crumb width so the mode label and helper cluster stay readable;
     keep the actions right-aligned. */
  [data-phase] header [class$="_crumbs"] {
    flex: 0 1 auto !important;
    min-width: 0 !important;
    max-width: 24vw !important;
  }
  [data-phase] header [class$="_headerActions"] {
    flex: 0 1 auto !important;
    min-width: 0 !important;
    margin-left: auto !important;
    justify-content: flex-end !important;
  }

  /* --- Settings dialog on mobile ---
     Near-full-width bottom sheet: nav tabs wrap into rows on top, options
     scroll below. Gated on the settings nav tab list (:has(> :first-child >
     :last-child > button)) so the transient export dialog keeps its official
     centered card. Requires :has() (Chromium 105+). */
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) {
    position: absolute !important;
    left: 8px !important;
    top: calc(env(safe-area-inset-top, 0px) + 12px) !important;
    width: calc(100vw - 16px) !important;
    max-width: calc(100vw - 16px) !important;
    height: auto !important;
    max-height: min(800px, calc(100dvh - 24px - env(safe-area-inset-top, 0px))) !important;
    flex-direction: column !important;
    border-radius: 14px !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child {
    width: 100% !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 6px !important;
    padding: 10px 12px 8px !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child > :first-child {
    display: none !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :first-child [class$="_navList"] {
    flex: 1 1 auto !important;
    min-width: 0 !important;
    flex-direction: row !important;
    flex-wrap: wrap !important;
    gap: 6px !important;
    overflow: visible !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child {
    flex: 1 1 auto !important;
    min-height: 0 !important;
  }
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])) > :last-child > :last-child {
    padding: 0 12px 24px !important;
  }
  /* The transient export dialog must never overflow the viewport. */
  [aria-modal="true"]:not(:has(> :first-child > :last-child > button)) {
    max-width: calc(100vw - 32px) !important;
  }

  /* --- Touch targets ---
     Anything tappable in the drawer / settings sheet gets a comfortable
     minimum height. */
  [data-dsh-remote-mobile="frame"] button,
  [aria-modal="true"] button {
    min-height: 36px !important;
  }

  @keyframes dsh-remote-mobile-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }
}

/* --- Wide / landscape phones (768-1023px): sheets stay centered, never
     edge-to-edge. (Adapted from dsh-web-mobile misc.css.ts; under the final
     R06C4C rule tablets never receive this stylesheet, so this block only
     fires on phones whose viewport happens to exceed 768px.) */
@media (min-width: 768px) and (max-width: 1023px) {
  [aria-modal="true"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])),
  [aria-modal="true"]:not(:has(> :first-child > :last-child > button)) {
    left: 0 !important;
    right: 0 !important;
    margin-left: auto !important;
    margin-right: auto !important;
    width: min(calc(100vw - 32px), 720px) !important;
    max-width: min(calc(100vw - 32px), 720px) !important;
  }
  [aria-modal="true"] [class$="_section"] {
    width: 100% !important;
    max-width: none !important;
  }
}

/* --- Desktop guard (>= 1024px): the mobile controls never appear even if
     the overlay effect left them mounted. The DSH official layout is
     untouched — every other rule lives inside the max-width: 1023px block. */
@media (min-width: 1024px) {
  [data-dsh-remote-mobile="fab"],
  [data-dsh-remote-mobile="backdrop"] {
    display: none !important;
  }
}
`
