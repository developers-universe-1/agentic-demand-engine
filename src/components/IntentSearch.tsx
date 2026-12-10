'use client'

import { useState } from 'react'
import type { IntentResult } from '@/lib/intent/engine'
interface Plan { plan_id: string; keywords: string[]; criteria: unknown; max_cost: number; interpretation: string }
interface Run { run_id: string; results: IntentResult[]; matched: number }
export default function IntentSearch({ initialRecords }: { initialRecords: string }) {
  const [token, setToken] = useState('')
  const [request, setRequest] = useState('Find software founders looking for outbound help')
  const [keywords, setKeywords] = useState('outbound')
  const [titles, setTitles] = useState('Founder')
  const [industries, setIndustries] = useState('SaaS')
  const [records, setRecords] = useState(initialRecords)
  const [listName, setListName] = useState('My intent audience')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [run, setRun] = useState<Run | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const terms = (value: string) => value.split(',').map(term => term.trim()).filter(Boolean)
  const call = async <T,>(name: string, args: unknown): Promise<T> => {
    const response = await fetch('/api/tools', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ name, arguments: args }) })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Tool request failed')
    return data.result as T
  }
  const act = async (action: () => Promise<void>) => {
    setError(''); setNotice(''); setBusy(true)
    try { await action() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request failed') } finally { setBusy(false) }
  }
  const field = 'mt-2 w-full rounded border border-zinc-700 bg-zinc-950 p-3 text-zinc-100'
  return <div className="max-w-5xl space-y-8">
    <header className="space-y-3"><h1 className="text-3xl font-bold">Intent Search</h1><p>Review a search plan, find evidence-backed prospects in supplied records, and save an audience. No external requests or paid model. The initial records below are fictitious examples.</p></header>
    <section className="rounded border border-zinc-700 p-5 space-y-4"><h2 className="text-xl font-semibold">Connect this local deployment</h2><p className="text-sm text-zinc-400">The operator must configure DEMAND_API_TOKEN on the server. Enter that token here; it stays in this page’s memory and is sent only to this deployment. Use this page only on a deployment you control.</p><label className="block">Operator token<input className={field} type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)} /></label></section>
    <section className="space-y-4"><h2 className="text-xl font-semibold">1. Describe and review</h2>
      <label className="block">Who and what buying moment?<textarea className={field} value={request} onChange={event => { setRequest(event.target.value); setPlan(null); setRun(null) }} /></label>
      <p className="text-sm text-zinc-400">Provide explicit filters below. Arbitrary natural language is interpreted by your calling agent; this form uses the filters you enter.</p>
      <div className="grid gap-4 md:grid-cols-3">{[{ label: 'Intent keywords, comma separated', value: keywords, set: setKeywords }, { label: 'Buyer titles, comma separated', value: titles, set: setTitles }, { label: 'Industries, comma separated', value: industries, set: setIndustries }].map(input => <label key={input.label} className="block">{input.label}<input className={field} value={input.value} onChange={event => { input.set(event.target.value); setPlan(null); setRun(null) }} /></label>)}</div>
      <button className="rounded bg-violet-600 px-5 py-3 disabled:opacity-40" disabled={busy || !token} onClick={() => act(async () => { setRun(null); setPlan(await call<Plan>('plan_intent_search', { request, keywords: terms(keywords), criteria: { titles: terms(titles), industries: terms(industries) }, min_fit_score: terms(titles).length || terms(industries).length ? 100 : 0 })) })}>Create local search plan</button>
      {plan && <div className="rounded border border-violet-700 p-4 space-y-3"><p>Maximum external cost: ${plan.max_cost}. No network search will run.</p><p>Keywords: {plan.keywords.join(', ')}</p><pre className="overflow-auto text-sm">{JSON.stringify(plan.criteria, null, 2)}</pre><p className="text-sm">{plan.interpretation}</p></div>}
    </section>
    <section className="space-y-4"><h2 className="text-xl font-semibold">2. Supply prospect evidence</h2><p>Paste an authorized, normalized JSON array. Each person needs person_id, name and signals with text, source_url and published_at. Use the examples as a format guide.</p><label className="block">Prospect records<textarea className={`${field} font-mono text-sm`} rows={14} value={records} onChange={event => { setRecords(event.target.value); setRun(null) }} /></label>
      <button className="rounded bg-violet-600 px-5 py-3 disabled:opacity-40" disabled={busy || !plan || !token} onClick={() => act(async () => { if (plan) setRun(await call<Run>('run_intent_search', { plan_id: plan.plan_id, records: JSON.parse(records) })) })}>Run reviewed local plan</button><p className="text-sm text-zinc-400">Each plan runs once. Create a new plan when changing records. Plans, completed runs and saved lists persist in the operator’s local SQLite database.</p>
    </section>
    {run && <section className="space-y-4"><h2 className="text-xl font-semibold">3. Results and audience</h2><p>{run.matched} {run.matched === 1 ? 'prospect' : 'prospects'} matched. Scores describe rule matches, not a guarantee of purchase intent.</p>{run.results.map(person => <article key={person.person_id} className="rounded border border-zinc-700 p-5 space-y-3"><h3 className="text-lg font-semibold">{person.name} · {person.title || 'Unknown title'}</h3><p>Buyer fit: {person.fit_score ?? 'unknown'} · Intent: {person.intent_score}</p>{person.evidence.map(item => <blockquote key={item.id} className="border-l border-violet-500 pl-4"><p>{item.text}</p><a className="underline" href={item.source_url} target="_blank" rel="noreferrer">Source evidence</a><p className="text-sm text-zinc-400">Published {item.published_at} · {item.intent_categories.join(', ')}</p></blockquote>)}</article>)}
      {run.results.length > 0 && <><label className="block">Audience name<input className={field} value={listName} onChange={event => setListName(event.target.value)} /></label><button className="rounded bg-violet-600 px-5 py-3 disabled:opacity-40" disabled={busy || !listName.trim()} onClick={() => act(async () => { const listId = `audience-${run.run_id}`; await call('save_intent_results', { run_id: run.run_id, list_id: listId, name: listName, person_ids: run.results.map(person => person.person_id) }); setNotice(`Audience saved as ${listId}. Read it with get_intent_list. No outreach was sent.`) })}>Save these results as an audience</button></>}
    </section>}
    {busy && <p role="status">Processing local records…</p>}{error && <p role="alert" className="text-red-300">{error}</p>}{notice && <p role="status" className="text-green-300">{notice}</p>}
  </div>
}
