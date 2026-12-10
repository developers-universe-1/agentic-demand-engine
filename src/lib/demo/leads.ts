export interface TimelineEvent {
  date: string
  action: string
  target: string
  type: 'like' | 'comment' | 'repost' | 'profile_view'
}

export interface Lead {
  id: string
  name: string
  title: string
  company: string
  companySize: string
  industry: string
  location: string
  engagementType: 'like' | 'comment' | 'repost' | 'profile_view'
  engagedProfile: string
  icpScore: number
  enriched: boolean
  email?: string
  phone?: string
  linkedinUrl: string
  lastEngagement: string
  tags: string[]
  timeline?: TimelineEvent[]
}

export const mockLeads: Lead[] = [
  {
    id: 'lead-1',
    name: 'Alexandra Chen',
    title: 'VP of Engineering',
    company: 'Example Organization 1',
    companySize: '5,000+',
    industry: 'Fintech',
    location: 'San Francisco, CA',
    engagementType: 'comment',
    engagedProfile: 'Example Creator A',
    icpScore: 94,
    enriched: true,
    email: 'alex.chen@example.org',
    phone: '+1 (415) 555-0192',
    linkedinUrl: 'https://example.org/people/alexandra-chen',
    lastEngagement: '2026-05-27T14:32:00Z',
    tags: ['decision-maker', 'engineering-lead', 'fintech'],
    timeline: [
      { date: '2026-05-27T14:32:00Z', action: 'Commented on post', target: 'Example Creator A', type: 'comment' },
      { date: '2026-05-25T09:15:00Z', action: 'Liked post', target: 'Example Creator A', type: 'like' },
      { date: '2026-05-22T11:40:00Z', action: 'Reposted thread', target: 'Example Creator B', type: 'repost' },
      { date: '2026-05-18T16:20:00Z', action: 'Viewed profile', target: 'Your Profile', type: 'profile_view' },
    ],
  },
  {
    id: 'lead-2',
    name: 'Marcus Williams',
    title: 'Head of Sales',
    company: 'Example Organization 2',
    companySize: '500-1,000',
    industry: 'SaaS',
    location: 'New York, NY',
    engagementType: 'repost',
    engagedProfile: 'Example Creator A',
    icpScore: 88,
    enriched: true,
    email: 'marcus.w@example.org',
    linkedinUrl: 'https://example.org/people/marcus-williams',
    lastEngagement: '2026-05-27T11:15:00Z',
    tags: ['sales-lead', 'saas', 'high-intent'],
    timeline: [
      { date: '2026-05-27T11:15:00Z', action: 'Reposted thread', target: 'Example Creator A', type: 'repost' },
      { date: '2026-05-24T08:30:00Z', action: 'Commented on post', target: 'Example Creator A', type: 'comment' },
      { date: '2026-05-20T14:10:00Z', action: 'Liked post', target: 'Example Creator C', type: 'like' },
    ],
  },
  {
    id: 'lead-3',
    name: 'Priya Sharma',
    title: 'CTO',
    company: 'Example Organization 3',
    companySize: '500-1,000',
    industry: 'DevTools',
    location: 'Remote',
    engagementType: 'like',
    engagedProfile: 'Example Creator D',
    icpScore: 91,
    enriched: true,
    email: 'priya@example.org',
    phone: '+1 (555) 234-5678',
    linkedinUrl: 'https://example.org/people/priya-sharma',
    lastEngagement: '2026-05-27T09:45:00Z',
    tags: ['c-level', 'technical', 'devtools'],
    timeline: [
      { date: '2026-05-27T09:45:00Z', action: 'Liked post', target: 'Example Creator D', type: 'like' },
      { date: '2026-05-26T10:00:00Z', action: 'Commented on post', target: 'Example Creator D', type: 'comment' },
      { date: '2026-05-21T13:25:00Z', action: 'Reposted thread', target: 'Example Organization 3', type: 'repost' },
      { date: '2026-05-15T09:50:00Z', action: 'Viewed profile', target: 'Your Profile', type: 'profile_view' },
    ],
  },
  {
    id: 'lead-4',
    name: 'Jordan Lee',
    title: 'Director of Growth',
    company: 'Example Organization 4',
    companySize: '1,000-5,000',
    industry: 'Design Tools',
    location: 'San Francisco, CA',
    engagementType: 'comment',
    engagedProfile: 'Example Creator C',
    icpScore: 82,
    enriched: false,
    linkedinUrl: 'https://example.org/people/jordan-lee',
    lastEngagement: '2026-05-26T16:20:00Z',
    tags: ['growth', 'design-tools', 'mid-market'],
    timeline: [
      { date: '2026-05-26T16:20:00Z', action: 'Commented on thread', target: 'Example Creator C', type: 'comment' },
      { date: '2026-05-23T11:05:00Z', action: 'Liked post', target: 'Example Creator C', type: 'like' },
      { date: '2026-05-19T15:40:00Z', action: 'Viewed profile', target: 'Your Profile', type: 'profile_view' },
    ],
  },
  {
    id: 'lead-5',
    name: 'Ryan Torres',
    title: 'Founder & CEO',
    company: 'Example Organization 5',
    companySize: '10-50',
    industry: 'AI / ML',
    location: 'Austin, TX',
    engagementType: 'repost',
    engagedProfile: 'Example Creator B',
    icpScore: 96,
    enriched: true,
    email: 'ryan@example.org',
    phone: '+1 (512) 555-0147',
    linkedinUrl: 'https://example.org/people/ryan-torres',
    lastEngagement: '2026-05-26T13:10:00Z',
    tags: ['founder', 'ai', 'early-stage', 'high-intent'],
    timeline: [
      { date: '2026-05-26T13:10:00Z', action: 'Reposted thread', target: 'Example Creator B', type: 'repost' },
      { date: '2026-05-25T07:20:00Z', action: 'Commented on post', target: 'Example Creator B', type: 'comment' },
      { date: '2026-05-22T12:00:00Z', action: 'Liked post', target: 'Example Creator B', type: 'like' },
      { date: '2026-05-10T09:30:00Z', action: 'Viewed profile', target: 'Your Profile', type: 'profile_view' },
      { date: '2026-04-28T14:15:00Z', action: 'Commented on post', target: 'Example Creator A', type: 'comment' },
    ],
  },
  {
    id: 'lead-6',
    name: 'Emily Park',
    title: 'Senior Product Manager',
    company: 'Example Organization 6',
    companySize: '100-500',
    industry: 'SaaS',
    location: 'Stockholm, Sweden',
    engagementType: 'profile_view',
    engagedProfile: 'Example Creator A',
    icpScore: 76,
    enriched: false,
    linkedinUrl: 'https://example.org/people/emily-park',
    lastEngagement: '2026-05-25T08:55:00Z',
    tags: ['product', 'saas', 'emea'],
    timeline: [
      { date: '2026-05-25T08:55:00Z', action: 'Viewed profile', target: 'Your Profile', type: 'profile_view' },
      { date: '2026-05-20T10:45:00Z', action: 'Liked post', target: 'Example Creator A', type: 'like' },
    ],
  },
  {
    id: 'lead-7',
    name: 'David Kim',
    title: 'VP of Revenue',
    company: 'Example Organization 7',
    companySize: '500-1,000',
    industry: 'SaaS',
    location: 'New York, NY',
    engagementType: 'like',
    engagedProfile: 'Example Creator C',
    icpScore: 85,
    enriched: true,
    email: 'david.kim@example.org',
    linkedinUrl: 'https://example.org/people/david-kim',
    lastEngagement: '2026-05-25T19:30:00Z',
    tags: ['revenue-lead', 'saas', 'enterprise'],
    timeline: [
      { date: '2026-05-25T19:30:00Z', action: 'Liked post', target: 'Example Creator C', type: 'like' },
      { date: '2026-05-22T08:15:00Z', action: 'Commented on post', target: 'Example Creator C', type: 'comment' },
      { date: '2026-05-18T11:30:00Z', action: 'Reposted thread', target: 'Example Creator A', type: 'repost' },
    ],
  },
  {
    id: 'lead-8',
    name: 'Sarah Johnson',
    title: 'Chief Technology Officer',
    company: 'Example Organization 8',
    companySize: '1,000-5,000',
    industry: 'Fintech',
    location: 'San Francisco, CA',
    engagementType: 'comment',
    engagedProfile: 'Example Creator B',
    icpScore: 93,
    enriched: true,
    email: 'sarah.j@example.org',
    phone: '+1 (415) 555-0284',
    linkedinUrl: 'https://example.org/people/sarah-johnson',
    lastEngagement: '2026-05-24T10:15:00Z',
    tags: ['c-level', 'fintech', 'technical', 'high-intent'],
    timeline: [
      { date: '2026-05-24T10:15:00Z', action: 'Commented on thread', target: 'Example Creator B', type: 'comment' },
      { date: '2026-05-21T09:00:00Z', action: 'Liked post', target: 'Example Creator B', type: 'like' },
      { date: '2026-05-17T13:45:00Z', action: 'Reposted thread', target: 'Example Creator B', type: 'repost' },
      { date: '2026-05-12T10:20:00Z', action: 'Viewed profile', target: 'Your Profile', type: 'profile_view' },
    ],
  },
]

export const mockWatchlist = [
  { id: 'watch-1', name: 'Example Creator A', handle: '@example-creator-a', followers: '850K', role: 'Product Thought Leader', category: 'Influencer' },
  { id: 'watch-2', name: 'Example Creator B', handle: '@example-creator-b', followers: '2.1M', role: 'Example Executive', category: 'Executive' },
  { id: 'watch-3', name: 'Example Creator C', handle: '@example-creator-c', followers: '320K', role: 'Example Organization 4 CEO', category: 'Founder' },
  { id: 'watch-4', name: 'Example Creator D', handle: '@example-creator-d', followers: '410K', role: 'Example Organization 3 CEO', category: 'Founder' },
]

export const icpTemplate = {
  titles: ['VP', 'Director', 'Head of', 'CTO', 'CEO', 'Founder'],
  industries: ['SaaS', 'Fintech', 'DevTools', 'AI / ML', 'HealthTech'],
  companySizes: ['10-50', '50-200', '200-1,000', '1,000-5,000', '5,000+'],
  locations: ['North America', 'EMEA', 'APAC'],
}
