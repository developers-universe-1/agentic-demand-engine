import { z } from 'zod'

const text = z.string().min(1).max(2000)
const id = z.string().min(1).max(200)
const channel = z.enum(['linkedin', 'email'])
const signal = z.object({
  id, person_id: id, type: z.enum(['post', 'follow', 'funding', 'hiring', 'job_change', 'like', 'comment', 'repost']),
  text, occurred_at: z.iso.datetime({ offset: true }), source_url: z.url(),
  profile_url: z.url().optional(),
}).strict()
const message = z.object({
  id, person_id: id, channel, text, received_at: z.iso.datetime({ offset: true }),
  campaign: id.optional(), follow_up_at: z.iso.datetime({ offset: true }).optional(),
}).strict()
const event = z.object({
  id, person_id: id, campaign: id, sender: id, offer: id, channel,
  type: z.enum(['sent', 'replied', 'positive_reply', 'bounced', 'meeting_booked']),
}).strict()

export const workflowSchemas = {
  find_signals: z.object({
    signals: z.array(signal).max(500), keywords: z.array(text).max(50).default([]),
    tracked_profiles: z.array(z.url()).max(100).default([]),
    since: z.iso.datetime({ offset: true }).optional(),
  }).strict(),
  assess_contacts: z.object({ contacts: z.array(z.object({
    person_id: id, email: z.email().optional(), phone: z.string().min(1).max(50).optional(),
    evidence: z.array(z.object({
      field: z.enum(['email', 'phone']), value: text,
      status: z.enum(['verified', 'invalid', 'unknown']), provider: id,
      checked_at: z.iso.datetime({ offset: true }),
    }).strict()).max(20).default([]),
  }).strict()).max(500) }).strict(),
  draft_outreach: z.object({
    person_name: z.string().min(1).max(200), signal,
    opening: z.string().min(1).max(100).default('Hi'),
    offer: z.string().min(1).max(500), call_to_action: z.string().min(1).max(300),
    channel,
  }).strict(),
  plan_sequence: z.object({
    person_id: id, start_at: z.iso.datetime({ offset: true }),
    steps: z.array(z.object({ channel, delay_hours: z.number().int().min(24).max(720), body: text }).strict()).min(1).max(10),
    suppressed: z.boolean().default(false), has_replied: z.boolean().default(false),
  }).strict(),
  organize_inbox: z.object({
    messages: z.array(message).max(500),
    positive_keywords: z.array(text).max(50).default(['interested', 'book a call', 'schedule a call']),
    stop_keywords: z.array(text).max(50).default(['unsubscribe', 'not interested', 'remove me', 'stop contacting']),
  }).strict(),
  campaign_analytics: z.object({ events: z.array(event).max(500) }).strict(),
}
export type WorkflowName = keyof typeof workflowSchemas
export const workflowDescriptions: Record<WorkflowName, string> = {
  find_signals: 'Filter and deduplicate supplied buying/engagement signals by tracked profile, keyword and time. Returns source evidence; does not crawl or monitor.',
  assess_contacts: 'Inspect supplied email/phone verification evidence. No external verification. Missing or conflicting evidence is not verified.',
  draft_outreach: 'Create a local message draft using a supplied signal, greeting, offer and CTA. Requires review; never sends.',
  plan_sequence: 'Plan paced LinkedIn/email steps locally with suppression/reply stops. Returns a review-required plan; never sends or schedules delivery.',
  organize_inbox: 'Merge supplied LinkedIn/email replies, flag keyword matches and opt-outs, and preserve follow-up dates. No inbox sync or notifications.',
  campaign_analytics: 'Compute recipient-based response, positive-reply, bounce and meeting rates from supplied campaign/sender/offer/channel events. No external tracking.',
}

export function executeWorkflow(name: WorkflowName, input: unknown): unknown {
  switch (name) {
    case 'find_signals': {
      const data = workflowSchemas.find_signals.parse(input)
      const seen = new Set<string>()
      const signals = data.signals.filter(item => {
        if (seen.has(item.id)) return false
        seen.add(item.id)
        return (!data.since || Date.parse(item.occurred_at) >= Date.parse(data.since))
          && (!data.tracked_profiles.length || Boolean(item.profile_url && data.tracked_profiles.includes(item.profile_url)))
          && (!data.keywords.length || data.keywords.some(word => item.text.toLowerCase().includes(word.toLowerCase())))
      }).sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
      return { signals, source: 'caller_supplied', live_monitoring: false, untrusted_data: true }
    }
    case 'assess_contacts': {
      const { contacts } = workflowSchemas.assess_contacts.parse(input)
      return { externally_verified_by_this_tool: false, contacts: contacts.map(contact => ({
        ...contact,
        assessment: (['email', 'phone'] as const).map(field => {
          const value = contact[field]
          const evidence = contact.evidence.filter(item => item.field === field && item.value === value)
          const statuses = new Set(evidence.map(item => item.status))
          return { field, value: value ?? null, status: !value ? 'missing' : statuses.size > 1 ? 'conflicting' : evidence[0]?.status ?? 'unknown', evidence }
        }),
      })) }
    }
    case 'draft_outreach': {
      const data = workflowSchemas.draft_outreach.parse(input)
      return {
        channel: data.channel, person_id: data.signal.person_id,
        body: `${data.opening} ${data.person_name}, I saw your ${data.signal.type.replace('_', ' ')}: “${data.signal.text}”\n\n${data.offer}\n\n${data.call_to_action}`,
        source_url: data.signal.source_url, signal_id: data.signal.id,
        method: 'local template using supplied text', requires_review: true, sent: false,
      }
    }
    case 'plan_sequence': {
      const data = workflowSchemas.plan_sequence.parse(input)
      if (data.suppressed || data.has_replied) return { person_id: data.person_id, blocked: true, reason: data.suppressed ? 'suppressed' : 'already_replied', steps: [], sent: false }
      let time = Date.parse(data.start_at)
      return { person_id: data.person_id, requires_review: true, sent: false, scheduled: false,
        stop_on_reply: true, stop_on_opt_out: true,
        steps: data.steps.map((step, index) => {
          // First step starts at start_at; each later delay is relative to the previous step.
          if (index) time += step.delay_hours * 3600000
          return { ...step, planned_at: new Date(time).toISOString() }
        }),
      }
    }
    case 'organize_inbox': {
      const data = workflowSchemas.organize_inbox.parse(input)
      const seen = new Set<string>()
      const messages = data.messages.filter(item => {
        const key = `${item.channel}:${item.id}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }).map(item => {
        const content = item.text.toLowerCase()
        const stop = data.stop_keywords.filter(word => content.includes(word.toLowerCase()))
        const positive = stop.length ? [] : data.positive_keywords.filter(word => content.includes(word.toLowerCase()))
        return { ...item, classification: stop.length ? 'opt_out' : positive.length ? 'potential_interest' : 'needs_review', matched_keywords: stop.length ? stop : positive, suppress_outreach: Boolean(stop.length) }
      }).sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at))
      return { messages, classification_method: 'keyword rules; review required', synced: false, notifications_sent: false }
    }
    case 'campaign_analytics': {
      const { events } = workflowSchemas.campaign_analytics.parse(input)
      const seen = new Set<string>()
      const groups = new Map<string, { campaign: string; sender: string; offer: string; channel: string; events: typeof events }>()
      for (const item of events) {
        const eventKey = JSON.stringify([item.channel, item.id])
        if (seen.has(eventKey)) continue
        seen.add(eventKey)
        const key = JSON.stringify([item.campaign, item.sender, item.offer, item.channel])
        if (!groups.has(key)) groups.set(key, { campaign: item.campaign, sender: item.sender, offer: item.offer, channel: item.channel, events: [] })
        groups.get(key)!.events.push(item)
      }
      return { method: 'unique recipients with a sent event per campaign/sender/offer/channel; rates use sent recipients', groups: [...groups.values()].map(group => {
        const sent = new Set(group.events.filter(item => item.type === 'sent').map(item => item.person_id))
        const count = (...types: string[]) => new Set(group.events.filter(item => types.includes(item.type) && sent.has(item.person_id)).map(item => item.person_id)).size
        const replies = count('replied', 'positive_reply'), positive = count('positive_reply'), bounces = count('bounced'), meetings = count('meeting_booked')
        const rate = (n: number) => sent.size ? n / sent.size : null
        return { campaign: group.campaign, sender: group.sender, offer: group.offer, channel: group.channel, sent_recipients: sent.size, replied_recipients: replies, positive_recipients: positive, bounced_recipients: bounces, meeting_recipients: meetings, response_rate: rate(replies), positive_reply_rate: rate(positive), bounce_rate: rate(bounces), meeting_rate: rate(meetings), unmatched_events: group.events.filter(item => item.type !== 'sent' && !sent.has(item.person_id)).length }
      }) }
    }
  }
}
