'use client'

import { useState } from 'react'
import { useAccount } from '../../../components/auth/AccountContext'
import { Badge, Button, EmptyState, ErrorState, Field, Panel, PageHeader, SkeletonPanel, Stat, useToast } from '../../../components/ui'
import { CHALLENGE_ICONS, ChallengeIcon, Icon } from '../../../components/ui/Icon'
import { invalidate, useApi } from '../../../hooks/useApi'
import { ApiError, del, patch, post } from '../../../lib/api'
import { challengeToForm, emptyForm, formToPayload, jsonToForm, slugify, type ChallengeForm } from '../../../lib/challengeForm'
import { fmt, relativeTime, shortDate } from '../../../lib/format'
import type { AdminChallenge, SystemHealth } from '../../../lib/types'

type Page = { items: AdminChallenge[]; total: number; limit: number; offset: number }
const PAGE = 20

export default function AdminPage() {
  const { account } = useAccount()
  if (account.role !== 'admin') {
    return (
      <>
        <PageHeader title="Admin" />
        <Panel><EmptyState icon="lock" title="Administrators only">Your account doesn&apos;t have administrator access. Ask an existing admin to grant it.</EmptyState></Panel>
      </>
    )
  }
  return <AdminConsole />
}

function AdminConsole() {
  const toast = useToast()
  const [offset, setOffset] = useState(0)
  const health = useApi<SystemHealth>('/api/admin/health')
  const list = useApi<Page>(`/api/admin/challenges?limit=${PAGE}&offset=${offset}&templates=false`)
  const templates = useApi<Page>('/api/admin/challenges?limit=50&templates=true')
  const [editing, setEditing] = useState<{ id: string | null; form: ChallengeForm } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const reload = () => { invalidate('/api/admin/'); invalidate('/api/me/dashboard') }

  async function toggle(c: AdminChallenge) {
    setBusyId(c.id)
    try {
      if (c.active) await del(`/api/admin/challenges/${c.id}`)
      else await patch(`/api/admin/challenges/${c.id}`, { active: true })
      toast(c.active ? `“${c.title}” deactivated.` : `“${c.title}” published.`, 'good')
      reload()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Action failed.', 'bad')
    } finally {
      setBusyId(null)
    }
  }

  async function refreshProblemset() {
    setRefreshing(true)
    try {
      const r = await post<{ refreshed: boolean }>('/api/admin/problemset/refresh')
      toast(r.refreshed ? 'Problemset refreshed.' : 'A refresh is already running.', 'good')
      void health.refetch()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Refresh failed.', 'bad')
    } finally {
      setRefreshing(false)
    }
  }

  const h = health.data
  return (
    <>
      <PageHeader title="Admin" subtitle="Challenges, templates and system health. Every action is authorised on the server."
        action={<Button variant="primary" icon="plus" onClick={() => setEditing({ id: null, form: emptyForm() })}>New challenge</Button>} />
      <div className="stack">
        {health.loading ? <SkeletonPanel h={140} /> : health.error && !h ? <Panel><ErrorState error={health.error} onRetry={health.refetch} /></Panel> : h && (
          <Panel eyebrow="System" title="Health" action={<Button size="sm" icon="sync" loading={refreshing} onClick={refreshProblemset}>Refresh problemset</Button>}>
            <div className="grid grid-4">
              <Stat label="Database" value={h.database ? <span className="row" style={{ gap: 6 }}><span className="dot" />OK</span> : <span className="delta-down">Down</span>} />
              <Stat label="Accounts" value={fmt(h.accounts)} sub={`${h.admins} admin${h.admins === 1 ? '' : 's'}`} />
              <Stat label="Handles" value={fmt(h.identities)} sub={`${h.verified_identities} verified`} />
              <Stat label="Submissions" value={fmt(h.submissions)} sub={`${fmt(h.problems)} problems`} />
            </div>
            <hr className="divider" />
            <div className="grid grid-2">
              <div className="stack-sm" style={{ fontSize: 13 }}>
                <div className="row-between"><span className="muted">Problemset synced</span><span>{relativeTime(h.problemset_synced_at)}</span></div>
                <div className="row-between"><span className="muted">Syncs running</span><span>{h.syncs_running}</span></div>
                <div className="row-between"><span className="muted">Recent syncs</span>
                  <span className="faint" style={{ textAlign: 'right' }}>{h.recent_syncs.slice(0, 3).map(s => `${s.handle} ${relativeTime(s.at)}`).join(' · ') || '—'}</span></div>
              </div>
              <div className="stack-sm" style={{ fontSize: 13 }}>
                <span className="muted">Failed syncs</span>
                {h.syncs_failed.length ? h.syncs_failed.map(f => (
                  <div key={f.handle} className="row-between"><span className="mono">{f.handle}</span><span className="delta-down" style={{ fontSize: 12 }}>{f.error}</span></div>
                )) : <span className="faint">None</span>}
              </div>
            </div>
          </Panel>
        )}

        {editing && (
          <ChallengeEditor key={editing.id ?? 'new'} id={editing.id} initial={editing.form}
            onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />
        )}

        <div className="grid grid-3">
          <Panel className="span-2" eyebrow="Published" title="Challenges" action={list.data && <Badge>{list.data.total} total</Badge>}>
            {list.loading ? <SkeletonPanel lines={4} h={160} />
              : list.error && !list.data ? <ErrorState error={list.error} onRetry={list.refetch} />
              : !list.data?.items.length ? <EmptyState icon="challenges" title="No challenges yet">Create one, or start from a template.</EmptyState>
              : (
                <>
                  {list.data.items.map(c => (
                    <div key={c.id} className={`admin-list-item ${c.active ? '' : 'archived'}`}>
                      <span className="challenge-icon"><ChallengeIcon icon={c.icon} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div className="row wrap" style={{ gap: 8 }}>
                          <strong>{c.title}</strong>
                          {c.active ? <Badge tone="good">Live</Badge> : <Badge>Inactive</Badge>}
                          <span className="faint mono" style={{ fontSize: 12 }}>{c.slug}</span>
                        </div>
                        <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
                          {c.definition.type} ≥ {c.definition.target} · +{c.reward_xp} XP · {c.starts_on ? shortDate(c.starts_on) : 'open'} → {c.ends_on ? shortDate(c.ends_on) : 'no end'}
                        </div>
                      </div>
                      <div className="row">
                        <Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing({ id: c.id, form: challengeToForm(c) })} aria-label={`Edit ${c.title}`}>Edit</Button>
                        <Button size="sm" variant={c.active ? 'danger' : 'secondary'} loading={busyId === c.id} onClick={() => toggle(c)}>
                          {c.active ? 'Deactivate' : 'Publish'}
                        </Button>
                      </div>
                    </div>
                  ))}
                  {list.data.total > PAGE && (
                    <div className="row-between" style={{ marginTop: 12 }}>
                      <span className="faint" style={{ fontSize: 12 }}>{offset + 1}–{Math.min(offset + PAGE, list.data.total)} of {list.data.total}</span>
                      <div className="row">
                        <Button size="sm" disabled={offset === 0} onClick={() => setOffset(o => Math.max(0, o - PAGE))}>Previous</Button>
                        <Button size="sm" disabled={offset + PAGE >= list.data.total} onClick={() => setOffset(o => o + PAGE)}>Next</Button>
                      </div>
                    </div>
                  )}
                </>
              )}
          </Panel>
          <Panel eyebrow="Reusable" title="Templates">
            {templates.data?.items.length ? (
              <div className="stack-sm">
                {templates.data.items.map(t => (
                  <div key={t.id} className="row-between" style={{ padding: '6px 0' }}>
                    <span className="row" style={{ gap: 8, minWidth: 0 }}><ChallengeIcon icon={t.icon} size={16} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span></span>
                    <span className="row">
                      <Button size="sm" variant="ghost" onClick={() => setEditing({ id: t.id, form: challengeToForm(t) })}>Edit</Button>
                      <Button size="sm" onClick={() => setEditing({ id: null, form: { ...challengeToForm(t), slug: `${t.slug}-${Date.now().toString(36).slice(-4)}`, is_template: false, active: true } })}>Use</Button>
                    </span>
                  </div>
                ))}
              </div>
            ) : <p className="muted" style={{ fontSize: 13 }}>Save any challenge as a template to reuse its rules. Templates never appear to players.</p>}
          </Panel>
        </div>
      </div>
    </>
  )
}

function ChallengeEditor({ id, initial, onClose, onSaved }: { id: string | null; initial: ChallengeForm; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState(initial)
  const [mode, setMode] = useState<'form' | 'json'>('form')
  const [json, setJson] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof ChallengeForm>(k: K, v: ChallengeForm[K]) => setF(prev => ({ ...prev, [k]: v }))

  function switchMode(next: 'form' | 'json') {
    if (next === mode) return
    if (next === 'json') {
      const { payload } = formToPayload(f)
      setJson(JSON.stringify(payload ?? { slug: f.slug, title: f.title, definition: { type: f.type, target: Number(f.target) || 1, filters: {} } }, null, 2))
    } else {
      const { form, error } = jsonToForm(json)
      if (error) return setServerError(`JSON: ${error}`)
      setF(form!)
      setServerError(null)
    }
    setMode(next)
  }

  async function save() {
    setServerError(null)
    let form = f
    if (mode === 'json') {
      const parsed = jsonToForm(json)
      if (parsed.error) return setServerError(`JSON: ${parsed.error}`)
      form = parsed.form!
    }
    const { payload, errors } = formToPayload(form)
    setErrors(errors)
    if (!payload) { if (mode === 'json') setServerError(Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' ')); return }
    setBusy(true)
    try {
      if (id) {
        const { slug: _slug, is_template: _t, ...update } = payload
        await patch(`/api/admin/challenges/${id}`, update)
      } else {
        await post('/api/admin/challenges', payload)
      }
      toast(id ? 'Challenge updated.' : payload.is_template ? 'Template saved.' : 'Challenge published.', 'good')
      onSaved()
    } catch (e) {
      setServerError(e instanceof ApiError ? e.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  const err = (k: string) => errors[k] ?? null
  return (
    <Panel eyebrow={id ? 'Edit' : 'Create'} title={id ? f.title || 'Edit challenge' : 'New challenge'}
      action={<>
        <div className="segmented" role="group" aria-label="Editor mode">
          <button aria-pressed={mode === 'form'} onClick={() => switchMode('form')}>Form</button>
          <button aria-pressed={mode === 'json'} onClick={() => switchMode('json')}>JSON</button>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close editor"><Icon name="x" size={14} /></Button>
      </>}>
      {mode === 'json' ? (
        <Field label="Challenge JSON" hint={<>Same shape as the API: <code>slug, title, description, icon, reward_xp, starts_on, ends_on, definition</code>.</>}>
          <textarea className="textarea" rows={16} value={json} onChange={e => setJson(e.target.value)} spellCheck={false} aria-label="Challenge JSON" />
        </Field>
      ) : (
        <div className="stack">
          <div className="grid grid-2">
            <Field label="Title" htmlFor="c-title" error={err('title')}>
              <input id="c-title" className="input" value={f.title} onChange={e => { set('title', e.target.value); if (!id) set('slug', slugify(e.target.value)) }} />
            </Field>
            <Field label="Slug" htmlFor="c-slug" error={err('slug')} hint={id ? 'Slugs are permanent.' : 'Unique id, generated from the title.'}>
              <input id="c-slug" className="input mono" value={f.slug} disabled={!!id} onChange={e => set('slug', e.target.value)} />
            </Field>
          </div>
          <Field label="Description" htmlFor="c-desc" error={err('description')}>
            <input id="c-desc" className="input" value={f.description} onChange={e => set('description', e.target.value)} />
          </Field>
          <Field label="Icon">
            <div className="icon-pick" role="group" aria-label="Icon">
              {CHALLENGE_ICONS.map(i => <button type="button" key={i} aria-pressed={f.icon === i} onClick={() => set('icon', i)} aria-label={i}><Icon name={i} size={16} /></button>)}
            </div>
          </Field>
          <div className="grid grid-3">
            <Field label="Rule" htmlFor="c-type">
              <select id="c-type" className="select" value={f.type} onChange={e => set('type', e.target.value as ChallengeForm['type'])}>
                <option value="solve_count">Solve N problems</option>
                <option value="practice_days">Practise on N days</option>
                <option value="hardest_rating">Solve a problem rated N+</option>
              </select>
            </Field>
            <Field label={f.type === 'hardest_rating' ? 'Rating' : 'Target (N)'} htmlFor="c-target" error={err('target')}>
              <input id="c-target" className="input" inputMode="numeric" value={f.target} onChange={e => set('target', e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label="Reward XP" htmlFor="c-xp" error={err('reward_xp')}>
              <input id="c-xp" className="input" inputMode="numeric" value={f.reward_xp} onChange={e => set('reward_xp', e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>
          <div className="grid grid-2">
            <Field label="Starts" htmlFor="c-start" hint="Empty = always open."><input id="c-start" className="input" type="date" value={f.starts_on} onChange={e => set('starts_on', e.target.value)} /></Field>
            <Field label="Ends" htmlFor="c-end" error={err('ends_on')}><input id="c-end" className="input" type="date" value={f.ends_on} onChange={e => set('ends_on', e.target.value)} /></Field>
          </div>
          <p className="eyebrow">Problem filters (optional)</p>
          <div className="grid grid-2">
            <Field label="Min rating" htmlFor="c-min" error={err('min_rating')}><input id="c-min" className="input" inputMode="numeric" value={f.min_rating} onChange={e => set('min_rating', e.target.value.replace(/\D/g, ''))} /></Field>
            <Field label="Max rating" htmlFor="c-max" error={err('max_rating')}><input id="c-max" className="input" inputMode="numeric" value={f.max_rating} onChange={e => set('max_rating', e.target.value.replace(/\D/g, ''))} /></Field>
            <Field label="Any of these tags" htmlFor="c-any" hint="Comma-separated, e.g. dp, greedy"><input id="c-any" className="input" value={f.tags_any} onChange={e => set('tags_any', e.target.value)} /></Field>
            <Field label="All of these tags" htmlFor="c-all"><input id="c-all" className="input" value={f.tags_all} onChange={e => set('tags_all', e.target.value)} /></Field>
            <Field label="Contest ids" htmlFor="c-cids" error={err('contest_ids')}><input id="c-cids" className="input" value={f.contest_ids} onChange={e => set('contest_ids', e.target.value)} /></Field>
          </div>
          <div className="row wrap" style={{ gap: 20 }}>
            <label className="checkbox"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} />Active (visible to players)</label>
            {!id && <label className="checkbox"><input type="checkbox" checked={f.is_template} onChange={e => set('is_template', e.target.checked)} />Save as template only</label>}
          </div>
        </div>
      )}
      {serverError && <div className="banner banner-bad" role="alert" style={{ marginTop: 14 }}><Icon name="alert" size={16} />{serverError}</div>}
      <div className="row" style={{ marginTop: 16 }}>
        <Button variant="primary" loading={busy} onClick={save}>{id ? 'Save changes' : f.is_template ? 'Save template' : 'Publish'}</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </Panel>
  )
}
