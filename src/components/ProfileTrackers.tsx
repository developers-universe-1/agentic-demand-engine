'use client'
import { useState } from 'react'
type Tracker = { tracker_id: string; revision: number; status: string; config: { name: string }; next_due: string }
type Engager = { person_id: string; attributes: { name?: string }; fit_score: number | null; engagement_strength: number; decision: string; evidence: { kind: string; post_url: string; comment_text?: string; reason: string }[] }
export default function ProfileTrackers({ initialConfig, initialBatch }: { initialConfig: string; initialBatch: string }) {
  const [token, setToken] = useState(''), [config, setConfig] = useState(initialConfig), [batch, setBatch] = useState(initialBatch)
  const [trackers, setTrackers] = useState<Tracker[]>([]), [selected, setSelected] = useState<Tracker | null>(null), [engagers, setEngagers] = useState<Engager[]>([])
  const [output, setOutput] = useState<unknown>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [since, setSince] = useState(new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10))
  const [offer, setOffer] = useState('A free outbound workflow checklist.'), [cta, setCta] = useState('Would that help?')
  const [candidates, setCandidates] = useState(JSON.stringify([{ profile_url: 'https://example.org/creators/outbound', topics: ['outbound'], description: 'Synthetic topic-only candidate' }], null, 2))
  const field = 'w-full rounded border border-zinc-700 bg-zinc-950 p-3 text-sm'
  async function call(name: string, args: unknown) {
    const response = await fetch('/api/tools', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ name, arguments: args }) })
    const value = await response.json(); if (!response.ok) throw new Error(value.error ?? 'Request failed'); return value.result
  }
  async function refresh() { setTrackers((await call('list_profile_trackers', {})).trackers) }
  async function run(action: () => Promise<unknown>) { setBusy(true); setError(''); try { setOutput(await action()); await refresh() } catch (e) { setError(e instanceof Error ? e.message : 'Request failed') } finally { setBusy(false) } }
  const args = { tracker_id: selected?.tracker_id }
  return <div className="max-w-6xl mx-auto p-8 space-y-6">
    <h1 className="text-3xl font-bold">Profile engagement tracking</h1>
    <p className="text-zinc-400">Track selected profiles from authorized JSON snapshots. Buyer fit and engagement strength are separate. Reactions do not establish buying intent. No messages are sent.</p>
    <p className="rounded border border-amber-800 bg-amber-950/30 p-3 text-sm">The prefilled configuration, candidate and engagement are synthetic. Replace them with authorized data for real research. Recurring collection requires registered feeds and the operator-run worker.</p>
    <label className="block">Workspace API token<input className={field} type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="Operator's DEMAND_API_TOKEN" /></label>
    <p className="text-xs text-zinc-500">Held in this page’s memory. Configure the secret on your server first.</p>
    <div className="grid lg:grid-cols-2 gap-6">
      <section className="space-y-3"><h2 className="text-xl font-semibold">Tracker settings</h2><label className="block">Configuration JSON<textarea className={`${field} font-mono h-72`} value={config} onChange={e => setConfig(e.target.value)} /></label>
        <div className="flex gap-2"><button disabled={busy} className="rounded bg-emerald-700 px-3 py-2 text-sm hover:bg-emerald-600 disabled:opacity-40" onClick={() => run(async () => { const row = await call('create_profile_tracker', { config: JSON.parse(config) }); setSelected(row); return row })}>Create paused tracker</button><button disabled={busy || !selected} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(async () => { const row = await call('update_profile_tracker', { ...args, expected_revision: selected!.revision, config: JSON.parse(config) }); setSelected(row); return row })}>Save and pause</button></div>
        <label className="block">Supplied candidate profiles<textarea className={`${field} font-mono h-36`} value={candidates} onChange={e => setCandidates(e.target.value)} /></label>
        <button disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(() => { const c = JSON.parse(config); return call('suggest_profiles', { request: c.name, criteria: c.criteria, topic_keywords: c.topic_keywords, candidates: JSON.parse(candidates) }) })}>Rank supplied candidates</button>
      </section>
      <section className="space-y-3"><h2 className="text-xl font-semibold">Saved trackers</h2><button disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(async () => { await refresh(); return { loaded: true } })}>Load trackers</button>
        {trackers.map(row => <button key={row.tracker_id} disabled={busy} className={`${field} text-left ${selected?.tracker_id === row.tracker_id ? 'border-emerald-600' : ''}`} onClick={() => { setSelected(row); setConfig(JSON.stringify(row.config, null, 2)); setEngagers([]) }}>{row.config.name} · {row.status} · revision {row.revision}</button>)}
        {selected && <><p className="text-sm break-all">Selected: {selected.tracker_id}</p><div className="flex flex-wrap gap-2">{(['resume', 'pause'] as const).map(verb => <button key={verb} disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(async () => { const row = await call(`${verb}_profile_tracker`, args); setSelected(row); return row })}>{verb === 'resume' ? 'Activate' : 'Pause'}</button>)}<button disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(() => call('get_profile_tracker', args))}>Inspect health and history</button><button disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(() => call('sync_profile_tracker_once', args))}>Refresh registered feeds</button></div>
          <label className="block">Normalized snapshot JSON<textarea className={`${field} font-mono h-52`} value={batch} onChange={e => setBatch(e.target.value)} /></label>
          <button disabled={busy} className="rounded bg-emerald-700 px-3 py-2 text-sm hover:bg-emerald-600 disabled:opacity-40" onClick={() => run(() => call('sync_profile_tracker_once', { ...args, batch: JSON.parse(batch) }))}>Import snapshot</button>
          <label className="block">Backfill start date<input type="date" className={field} value={since} onChange={e => setSince(e.target.value)} /></label><button disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(() => call('backfill_profile_tracker', { ...args, since: new Date(since).toISOString(), max_posts: 50, batch: JSON.parse(batch) }))}>Backfill supplied snapshot</button>
          <button disabled={busy} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(async () => { const result = await call('get_profile_engagers', { ...args, include_unqualified: true, include_inactive: true }); setEngagers(result.engagers); return result })}>Inspect engagers</button></>}
      </section>
    </div>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Review engagement and draft</h2><label className="block">Offer<input className={field} value={offer} onChange={e => setOffer(e.target.value)} /></label><label className="block">Call to action<input className={field} value={cta} onChange={e => setCta(e.target.value)} /></label>
      {engagers.map(person => <article key={person.person_id} className="rounded border border-zinc-800 p-4 space-y-2"><h3>{person.attributes.name ?? 'Unknown engager'} · {person.decision}</h3><p>Buyer fit: {person.fit_score ?? 'unknown'} · Engagement strength: {person.engagement_strength}</p>{person.evidence.map((e, i) => <p key={i} className="text-sm text-zinc-400">{e.kind}: {e.comment_text ?? e.reason} · <a href={e.post_url} target="_blank" rel="noopener noreferrer" className="underline">Post source</a></p>)}<button disabled={busy || person.decision !== 'qualified'} className="rounded border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800 disabled:opacity-40" onClick={() => run(() => call('draft_engagement_outreach', { ...args, person_id: person.person_id, channel: 'email', offer, call_to_action: cta }))}>Create unsent draft</button></article>)}
    </section>
    {error && <p role="alert" className="text-red-400">{error}</p>}
    <section aria-live="polite"><h2 className="text-xl font-semibold">Tool result</h2><pre className="mt-3 whitespace-pre-wrap break-words max-h-[36rem] overflow-auto rounded bg-zinc-950 p-4 text-xs">{output ? JSON.stringify(output, null, 2) : 'Results and review-required drafts appear here.'}</pre></section>
  </div>
}
