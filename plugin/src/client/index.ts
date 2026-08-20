/**
 * dsh-remote-web-gateway — browser half.
 *
 *   - registers the 远程控制 settings section (QR + pairing code +
 *     device management) over the loopback-only management RPC
 *   - injects the phone layer ONLY when the R06C4C device classifier says
 *     phone (explicit phone & short side < 600, or unknown & short side
 *     < 560 & coarse pointer); classification is 100% synchronous (R06C4C1)
 *     and final on the first frame. Tablets / desktops / narrow desktop
 *     windows get 完全使用 DSH 原生 UI — no plugin CSS, no phone chrome, no
 *     drawer
 *   - on a non-loopback page (a remote phone), the section only explains that
 *     management happens on the computer — it never renders the QR flow.
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
// Type-only merges: settings.section SlotMap, ctx.locale, ctx.layout.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'

import { createRemoteClient } from './rpc-client.ts'
import { NS, zh, en } from './locales.ts'
import { RemoteAccessSection } from './RemoteAccessSection.tsx'
import { getPhoneDetection } from './mobile/detect-browser.ts'
import { installMobileCss, installPhoneChrome } from './mobile/index.ts'
import { MobileOverlay } from './mobile/MobileOverlay.tsx'

/** Stable plugin id (package name) — used for the style-tag ownership mark. */
const PLUGIN_ID = 'dsh-remote-web-gateway'

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale', 'connection', 'layout']

/**
 * Mount every browser surface.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-remote-web-gateway: dictionaries')

  // R06C4C/R06C4C1: the ENTIRE phone layer is gated on the device classifier
  // (phone → existing Phone Enhancements; NOT phone → native DSH UI, nothing
  // is injected and the drawer never mounts). The classifier is 100%
  // synchronous — the decision is final on the first frame and never flips
  // within the page session, so these effects run exactly once.
  const phone = getPhoneDetection()

  ctx.effect(() => (phone.isPhone ? installMobileCss(PLUGIN_ID) : () => {}), 'dsh-remote-web-gateway: mobile styles')
  ctx.effect(() => (phone.isPhone ? installPhoneChrome() : () => {}), 'dsh-remote-web-gateway: phone chrome')

  const remote = createRemoteClient(ctx.get('connection') as ConnectionHandle)

  // Mobile drawer overlay (backdrop + floating open button).
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'dsh-remote-mobile-overlay',
    order: 30,
    locale: NS,
    inject: () => ({
      toggleSidebar: () => { ctx.layout.toggleSidebar() },
    }),
  }, MobileOverlay))

  // The settings page — right after 通用设置 (General, order 0), same
  // placement pattern the shipped first-class sections use.
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'remote-access',
    order: 1,
    label: () => t('nav'),
    locale: NS,
    inject: () => ({ api: remote }),
  }, RemoteAccessSection))
}
