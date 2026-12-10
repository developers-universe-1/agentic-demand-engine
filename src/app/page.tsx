import Link from 'next/link'
export default function Home() {
  return <main className="max-w-4xl mx-auto px-6 py-24 space-y-10">
    <p className="text-violet-400">COMMUNITY · MIT OPEN SOURCE</p>
    <h1 className="text-5xl font-bold">Intent research and monitoring for AI agents.</h1>
    <p className="text-xl text-zinc-300">Search supplied evidence, monitor registered JSON/RSS feeds, review intent, and save local audiences. Use MCP, REST, a JSON CLI or portable OpenClaw skills. Free to run, use and extend.</p>
    <div className="flex gap-6"><Link href="/dashboard/intent-search">Open Intent Search →</Link><Link href="/dashboard/intent-monitors">Open Intent Monitors →</Link><a href="https://github.com/developers-universe-1/agentic-demand-engine">Install from GitHub →</a></div>
    <section className="space-y-4"><h2 className="text-2xl font-semibold">Bring your own data provider</h2><p>Connect your Apify account to read an existing dataset, or map a JSON export from another authorized provider. Local JSON imports and ICP scoring require no API key or paid model. Optional provider usage and hosting may cost money.</p></section>
    <section className="space-y-4"><h2 className="text-2xl font-semibold">Built for agent hosts</h2><p>Give your MCP client the local server, or connect your Grok or other agent runtime to the documented HTTP tools. Hosts must be configured; models do not automatically install this repo.</p><div className="flex gap-6"><a href="/api/tools">Tool schemas</a><a href="/api/openapi.json">OpenAPI</a><a href="/llms.txt">Agent instructions</a></div></section>
    <p className="text-zinc-400">Intent Search processes supplied records; its initial examples and other dashboard pages use synthetic data. Live contact enrichment, notifications, CRM writes and unconfigured social monitoring are not connected.</p>
    <footer className="flex gap-6"><Link href="/pricing">Free community access</Link></footer>
  </main>
}
