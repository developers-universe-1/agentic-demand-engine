import Link from 'next/link'
export default function PricingPage() {
  return <main className="max-w-3xl mx-auto px-6 py-24 space-y-8">
    <h1 className="text-4xl font-bold">Free for the open-source community</h1>
    <p className="text-zinc-300">Every implemented tool is available under MIT. No subscription, feature tiers or account required.</p>
    <p>Run the synthetic demo, import your own JSON records and score ICP fit locally without API keys. Connect your own Apify account to read existing datasets. Provider usage and hosting may have separate costs.</p>
    <p>Intent Search, Intent Monitor and Profile Tracking process supplied/configured evidence and save local audiences. Monitoring requires an operator-run worker and registered JSON/RSS feeds. Other dashboard pages use sample data; contact enrichment, notifications and CRM writes are not connected.</p>
    <div className="flex gap-6"><Link href="/dashboard">Open demo dashboard →</Link><a href="https://github.com/developers-universe-1/agentic-demand-engine">Get the source →</a></div>
    <div className="flex gap-6"><a href="/api/openapi.json">OpenAPI</a><a href="/llms.txt">Agent guide</a></div>
  </main>
}
