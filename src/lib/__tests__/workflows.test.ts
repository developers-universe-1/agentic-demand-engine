import { executeTool } from '../tools'
const signal = { id: 's1', person_id: 'p1', type: 'hiring', text: 'Hiring sales engineers', occurred_at: '2026-12-10T12:00:00Z', source_url: 'https://example.org/post/1', profile_url: 'https://example.org/profile/1' }
describe('GTM workflows', () => {
  it('filters and deduplicates signals while retaining evidence', async () => {
    expect(await executeTool('find_signals', { signals: [signal, signal, { ...signal, id: 's2', text: 'Other topic' }], keywords: ['sales'], since: '2026-12-01T00:00:00Z', tracked_profiles: [signal.profile_url] })).toMatchObject({ signals: [signal], live_monitoring: false })
  })
  it('does not verify contacts without matching provider evidence', async () => {
    const result = await executeTool('assess_contacts', { contacts: [{ person_id: 'p1', email: 'a@example.org', evidence: [{ field: 'email', value: 'b@example.org', status: 'verified', provider: 'export', checked_at: '2026-12-10T00:00:00Z' }] }] })
    expect(result).toMatchObject({ externally_verified_by_this_tool: false, contacts: [{ assessment: [{ field: 'email', status: 'unknown' }, { field: 'phone', status: 'missing' }] }] })
  })
  it('flags conflicting contact evidence', async () => {
    const evidence = { field: 'email', value: 'a@example.org', provider: 'export', checked_at: '2026-12-10T00:00:00Z' }
    expect(await executeTool('assess_contacts', { contacts: [{ person_id: 'p1', email: evidence.value, evidence: [{ ...evidence, status: 'verified' }, { ...evidence, status: 'invalid' }] }] })).toMatchObject({ contacts: [{ assessment: [{ status: 'conflicting' }, { status: 'missing' }] }] })
  })
  it('drafts from an explicit signal without sending', async () => {
    expect(await executeTool('draft_outreach', { person_name: 'Example', signal, channel: 'email', offer: 'We help plan outreach.', call_to_action: 'Would a short overview help?' })).toMatchObject({ signal_id: 's1', source_url: signal.source_url, requires_review: true, sent: false })
  })
  it('plans spaced channel steps and blocks suppressed or replied contacts', async () => {
    const data = { person_id: 'p1', start_at: '2026-12-10T12:00:00Z', steps: [{ channel: 'linkedin', delay_hours: 24, body: 'First draft' }, { channel: 'email', delay_hours: 48, body: 'Second draft' }] }
    expect(await executeTool('plan_sequence', data)).toMatchObject({ scheduled: false, steps: [{ planned_at: '2026-12-10T12:00:00.000Z' }, { planned_at: '2026-12-12T12:00:00.000Z' }] })
    expect(await executeTool('plan_sequence', { ...data, suppressed: true })).toMatchObject({ blocked: true, steps: [] })
    expect(await executeTool('plan_sequence', { ...data, has_replied: true })).toMatchObject({ blocked: true, steps: [] })
  })
  it('keeps opt-outs above positive keywords and deduplicates within each channel', async () => {
    const item = { id: 'm1', person_id: 'p1', channel: 'email', text: 'Not interested, unsubscribe', received_at: '2026-12-10T12:00:00Z' }
    expect(await executeTool('organize_inbox', { messages: [item, item] })).toMatchObject({ messages: [{ classification: 'opt_out', suppress_outreach: true }], notifications_sent: false })
  })
  it('counts unique sent recipients and reports orphan events without inflating rates', async () => {
    const base = { person_id: 'p1', campaign: 'c1', sender: 's1', offer: 'o1', channel: 'email' }
    expect(await executeTool('campaign_analytics', { events: [{ ...base, id: 'e1', type: 'sent' }, { ...base, id: 'e2', type: 'sent' }, { ...base, id: 'e3', type: 'positive_reply' }, { ...base, id: 'e4', person_id: 'orphan', type: 'replied' }] })).toMatchObject({ groups: [{ sent_recipients: 1, replied_recipients: 1, response_rate: 1, positive_reply_rate: 1, unmatched_events: 1 }] })
  })
  it('does not divide by zero and exposes integration limits', async () => {
    expect(await executeTool('campaign_analytics', { events: [{ id: 'e1', person_id: 'p1', campaign: 'c', sender: 's', offer: 'o', channel: 'email', type: 'replied' }] })).toMatchObject({ groups: [{ response_rate: null }] })
    expect(await executeTool('get_capabilities', {})).toMatchObject({ license: 'MIT', software_fee: 0, features: expect.arrayContaining([expect.objectContaining({ tool: 'plan_sequence', limitation: expect.any(String) })]) })
  })
})
