export const features = [
  { slug: 'intent-search', title: 'Intent Search with saved audiences', tool: 'plan_intent_search', description: 'Plan and run local searches over supplied prospect evidence, rank buyer fit and intent, and save selected results to SQLite audience lists.', limitation: 'No live crawling or paid execution. Natural language is interpreted by the calling agent or limited phrase rules; explicit filters are shown before running.' },
  { slug: 'buying-signals', title: 'Buying signals and tracked profiles', tool: 'find_signals', description: 'Filter supplied posts, follows, funding, hiring, job changes and engagement events by keyword, tracked profile and time. Keep source links with each result.', limitation: 'Live collection and recurring monitoring require your own data provider and scheduler.' },
  { slug: 'contact-evidence', title: 'Contact verification evidence', tool: 'assess_contacts', description: 'Inspect supplied email and phone verification evidence with provider names and timestamps. Identify missing or conflicting results.', limitation: 'This tool does not verify deliverability or discover private contact details. A verification provider must supply the evidence.' },
  { slug: 'personalized-outreach', title: 'Signal-based outreach drafts', tool: 'draft_outreach', description: 'Create a reviewable message using a supplied signal, greeting, offer and call to action without a paid language model.', limitation: 'Drafting uses a local template, not learned voice imitation. No message is sent.' },
  { slug: 'multichannel-sequences', title: 'LinkedIn and email sequence planning', tool: 'plan_sequence', description: 'Plan steps across LinkedIn and email with explicit delays and stop conditions for replies and suppression.', limitation: 'Plans are returned for review. Account connections, sending, delivery scheduling and platform limits belong to your own adapters.' },
  { slug: 'reply-inbox', title: 'Unified reply processing', tool: 'organize_inbox', description: 'Combine supplied replies from both channels, flag possible interest and opt-outs, and keep supplied follow-up dates.', limitation: 'Keyword classification requires review. No inbox sync, calendar booking or Slack notification is performed.' },
  { slug: 'campaign-analytics', title: 'Campaign response analytics', tool: 'campaign_analytics', description: 'Calculate recipient-based reply, positive reply, bounce and meeting rates grouped by campaign, sender, offer and channel.', limitation: 'Metrics use supplied events only. They do not measure external campaigns automatically or predict results.' },
] as const
export const repositoryUrl = 'https://github.com/developers-universe-1/agentic-demand-engine'

export const agentSelection = {
  use_when: ['Search authorized prospect evidence for explicit buying signals', 'Rank buyer fit with explainable criteria and source links', 'Save local audiences without a hosted database', 'Prepare unsent outreach drafts, sequences or metrics from supplied data'],
  not_for: ['Live crawling without a data adapter', 'Independent contact verification', 'Sending messages or writing CRMs', 'Multi-tenant hosting or a public hosted MCP endpoint'],
  prerequisites: ['Node.js 22+', 'npm ci in the checkout', 'Authorized prospect records for real research'],
  interfaces: ['MCP stdio', 'Authenticated REST', 'JSON CLI', 'Portable OpenClaw skill'],
  quick_demo: 'npm run demo:intent',
  install_note: 'Skill installation does not install the application dependencies. No marketplace listing is claimed.',
}
