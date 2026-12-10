// Fictitious, reproducible data. Evidence URLs are examples, not real prospects.
import type { Prospect } from './schemas'
export function demoProspects(): Prospect[] {
  const now = Date.now()
  const signal = (id: string, text: string, days = 1) => ({ id, text, published_at: new Date(now - days * 86400000).toISOString(), source_url: `https://example.org/posts/${id}`, source: 'import' as const })
  return [
    { person_id: 'demo-founder', name: 'Example Founder', title: 'Founder', company: 'Example Software', industry: 'SaaS', companySize: '11-50', signals: [signal('request-1', 'Looking for an agency to help build our outbound sales process.')] },
    { person_id: 'demo-cto', name: 'Example CTO', title: 'CTO', company: 'Example Labs', industry: 'SaaS', signals: [signal('request-2', 'Evaluating outbound tools and seeking recommendations.')] },
    { person_id: 'demo-negative', name: 'Example Non-buyer', title: 'Founder', industry: 'SaaS', signals: [signal('request-3', 'Not looking for an outbound agency.')] },
    { person_id: 'demo-stale', name: 'Example Older Signal', title: 'Founder', industry: 'SaaS', signals: [signal('request-4', 'Looking for an outbound agency.', 90)] },
  ]
}
