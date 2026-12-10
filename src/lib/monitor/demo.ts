import type { MonitorRecord } from './schemas'
export function monitorDemoRecords(): MonitorRecord[] {
  const signal = (id: string, text: string, context: 'first_party' | 'unknown') => ({ id, text, context, source_url: `https://example.org/posts/${id}`, published_at: new Date(Date.now() - 3600000).toISOString(), source: 'import' as const })
  return [
    { person_id: 'example-founder', name: 'Fictitious Founder', title: 'Founder', industry: 'SaaS', profile_url: 'https://example.org/people/founder', signals: [signal('direct-request', 'We are looking for outbound help', 'first_party')] },
    { person_id: 'example-review', name: 'Fictitious Author to Review', title: 'Founder', industry: 'SaaS', signals: [signal('review-request', 'Looking for outbound recommendations', 'unknown')] },
    { person_id: 'example-advert', name: 'Fictitious Advert', title: 'Founder', signals: [signal('advert', 'We offer outbound services, buy now', 'first_party')] },
  ]
}
