/**
 * GitHub 身份认证 card (R05) — HOST binding only.
 *
 * The host runs the GitHub Device Flow; the card shows the verification URL
 * + user code and polls the loopback RPC (never GitHub directly). On success
 * the host persists ONLY { githubUserId, githubLogin, boundAt } — no token
 * ever reaches this page, the logs, or the disk.
 *
 * Remote (phone) login happens on the public /pair page and is NOT managed
 * here; this card only binds the allowed identity on the computer.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'

import { REMOTE_ERROR_MESSAGES, type GithubFlowView, type GithubStatusView, type RemoteErrorCode } from '../wire.js'
import type { RemoteAccessKey } from './locales.js'
import type { RemoteClient } from './rpc-client.js'

export interface GithubBindCardProps {
  readonly api: RemoteClient
  readonly t: (key: RemoteAccessKey) => string
}

const s = {
  card: {
    background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
    border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1))',
    borderRadius: 12,
    padding: '16px 20px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 10,
  },
  row: { display: 'flex', alignItems: 'center' as const, gap: 10, flexWrap: 'wrap' as const },
  actionsRight: { display: 'flex', alignItems: 'center' as const, justifyContent: 'flex-end' as const, gap: 10 },
  title: { fontSize: 13, fontWeight: 600, margin: 0, color: 'var(--dsw-alias-label-primary, inherit)' },
  hint: { fontSize: 12, lineHeight: 1.5, margin: 0, color: 'var(--dsw-alias-label-secondary, #6b7280)' },
  code: {
    fontSize: 22,
    fontWeight: 700,
    letterSpacing: 3,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--dsw-alias-label-primary, inherit)',
  },
  error: {
    fontSize: 12,
    lineHeight: 1.5,
    margin: 0,
    // R06C2: error text must never sit on the -error-* background — in the DSH
    // dark theme primary == secondary (same red) and the alert renders blank.
    color: 'var(--dsw-alias-state-error-primary, #dc2626)',
    background: 'var(--dsw-alias-bg-layer-2, rgba(0,0,0,.04))',
    borderLeft: '3px solid var(--dsw-alias-state-error-primary, #dc2626)',
    borderRadius: 8,
    padding: '8px 12px',
  },
}

function friendly(errorCode: RemoteErrorCode): string {
  return REMOTE_ERROR_MESSAGES[errorCode]?.zh ?? REMOTE_ERROR_MESSAGES['internal'].zh
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function GithubBindCard({ api, t }: GithubBindCardProps) {
  const [state, setState] = useState<GithubStatusView | null>(null)
  const [flow, setFlow] = useState<GithubFlowView | null>(null)
  const [polling, setPolling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const timerRef = useRef<number | undefined>(undefined)

  const refresh = useCallback(async (): Promise<void> => {
    setState(await api.githubStatus())
  }, [api])

  useEffect(() => {
    void refresh()
    return () => {
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current)
    }
  }, [refresh])

  const poll = useCallback(async (target: GithubFlowView): Promise<void> => {
    const result = await api.githubBindPoll(target.flowId)
    if (typeof result === 'string') {
      setError(friendly(result))
      setFlow(null)
      setPolling(false)
      return
    }
    if (result.status === 'ready') {
      setFlow(null)
      setPolling(false)
      setError(null)
      void refresh()
      return
    }
    if (result.status === 'pending' || result.status === 'slow_down') {
      const intervalMs = (result.intervalMs > 0 ? result.intervalMs : 5) * 1000
      timerRef.current = window.setTimeout(() => { void poll(target) }, intervalMs)
      return
    }
    // denied | expired | not-found
    setFlow(null)
    setPolling(false)
    setError(result.status === 'expired' ? t('githubExpired') : result.status === 'denied' ? t('githubDenied') : t('githubFailed'))
  }, [api, refresh, t])

  const bind = useCallback(async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const result = await api.githubBindStart()
    if (typeof result === 'string') {
      setError(friendly(result))
      setBusy(false)
      return
    }
    setFlow(result)
    setPolling(true)
    setBusy(false)
    const intervalMs = (result.intervalMs > 0 ? result.intervalMs : 5) * 1000
    timerRef.current = window.setTimeout(() => { void poll(result) }, intervalMs)
  }, [api, poll])

  const unbind = useCallback(async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const result = await api.githubUnbind()
    setBusy(false)
    if (result.ok) {
      setState({ configured: state?.configured ?? false, bound: false, remoteLoginAvailable: false })
    } else {
      setError(friendly(result.errorCode))
    }
  }, [api, state])

  if (state === null) {
    return (
      <div style={s.card} data-dsh-remote-github>
        <h3 style={s.title}>{t('githubTitle')}</h3>
        <p style={s.hint}>{t('githubPending')}</p>
      </div>
    )
  }

  return (
    <div style={s.card} data-dsh-remote-github>
      <div style={s.row}>
        <h3 style={s.title}>{t('githubTitle')}</h3>
        <span style={s.hint}>{state.bound ? t('githubBound') : t('githubUnbound')}</span>
      </div>

      {!state.configured ? (
        <p style={s.hint}>{t('githubNotConfigured')}</p>
      ) : flow !== null ? (
        <>
          <p style={s.hint}>{t('githubBindingHint')}</p>
          <p style={{ ...s.hint, color: 'var(--dsw-alias-state-warn-primary, #b45309)' }}>
            {t('githubPhishingWarning')}
          </p>
          <div style={s.row}>
            <span style={s.hint}>{t('githubVerificationUrl')}:</span>
            <a
              href={flow.verificationUri}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12, color: 'var(--dsw-alias-brand-primary, #2f6fed)', wordBreak: 'break-all' }}
            >
              {flow.verificationUri}
            </a>
          </div>
          <div style={s.row}>
            <span style={s.hint}>{t('githubUserCode')}:</span>
            <span style={s.code}>{flow.userCode}</span>
          </div>
          <p style={s.hint}>{t('githubPending')}</p>
        </>
      ) : state.bound ? (
        <>
          <p style={s.hint}>
            @{state.githubLogin} · id {String(state.githubUserId)}
            {state.boundAt !== undefined ? ` · ${formatTime(state.boundAt)}` : ''}
          </p>
          <div style={s.actionsRight}>
            <Button variant="outline" size="md" onClick={() => { void unbind() }} disabled={busy}>
              {t('githubUnbind')}
            </Button>
          </div>
        </>
      ) : (
        <div style={s.actionsRight}>
          <Button variant="primary" size="md" onClick={() => { void bind() }} disabled={busy || polling}>
            {t('githubBind')}
          </Button>
        </div>
      )}

      {error !== null && error !== '' && <p style={s.error}>{error}</p>}
    </div>
  )
}
