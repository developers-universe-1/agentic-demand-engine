# Open-source scope and source map

All project-authored code and documentation in this repository are available under the root [MIT License](../LICENSE). This includes every implemented tool, the dashboard, workers, adapters, examples, tests and agent skills. You may inspect, use, modify, self-host and redistribute them, including for commercial use, subject to the license's notice requirements. There is no separate premium edition, software subscription, license-key activation or vendor-hosted backend required by the implemented local tools.

Third-party dependencies retain their own licenses. External datasets, provider accounts and platform APIs retain their own terms; the project's MIT license does not grant rights to those services or data.

## Find the implementation

The [machine-readable catalog](../agent-tools.json) contains the exact 40 tool names and input schemas. The shared [tool registry](../src/lib/tools/index.ts) connects validation, execution and discovery.

| Implemented feature group | Tools | Published source |
| --- | --- | --- |
| Intent Search and saved audiences | 7 | [Search engine](../src/lib/intent/engine.ts), [schemas](../src/lib/intent/schemas.ts), [SQLite store](../src/lib/intent/store.ts) |
| Recurring Intent Monitor | 10 | [Monitor engine](../src/lib/monitor/engine.ts), [feed adapters](../src/lib/monitor/sources.ts), [audience delivery](../src/lib/monitor/delivery.ts) |
| Profile engagement tracking | 11 | [Tracker engine](../src/lib/profiles/engine.ts), [ingestion and identity](../src/lib/profiles/ingest.ts), [scoring](../src/lib/profiles/scoring.ts), [audience reconciliation](../src/lib/profiles/audience.ts), [feed adapters](../src/lib/profiles/sources.ts) |
| Signals, contact-evidence assessment, drafts, sequence plans, supplied reply processing and analytics | 6 | [Workflow schemas and handlers](../src/lib/tools/workflows.ts) |
| Capabilities, synthetic lead/watchlist samples, ICP scoring, normalized imports and existing Apify dataset reads | 6 | [Core schemas and handlers](../src/lib/tools/index.ts) |

The [MCP server](../src/mcp/server.ts), [REST endpoint](../src/app/api/tools/route.ts) and [JSON CLI](../scripts/tool.ts) call the same shared handlers. The [background worker](../scripts/monitor-worker.ts) runs both monitor types. Dashboard source is in [components](../src/components) and [app routes](../src/app). No implementation of an advertised tool is withheld in a private package.

## What free means

- All implemented tools are available without paying a software fee or buying a model subscription. Local scoring, templates, supplied-data processing and synthetic demos need no provider key.
- Recurring monitoring requires an operator-run worker and authorized configured feeds. The worker source and feed adapters are included.
- The HTTP bearer token is a secret you configure to protect your own deployment, not a purchased license. Local MCP/CLI execution does not require this HTTP token.
- Apify reads require your own provider token and existing dataset. Other services can supply authorized exports through the documented data contracts. Provider usage, email accounts, data and hosting may cost money.
- You can run the local software without buying a hosted service from the maintainers.

## Feature boundaries

Open-source availability does not mean feature parity with every other sales platform. The current implementation includes intent research, recurring configured-feed monitoring, profile engagement reconciliation, saved local audiences and deterministic GTM planning tools.

It does not include native social scraping, independent contact verification, message sending, live inbox synchronization or CRM writes. Contact assessment inspects supplied verification evidence; sequences are plans; reply processing and analytics operate on supplied events. Remaining demonstration screens are labeled synthetic. These limits describe functionality, not a paid upgrade path. See [the feature catalog](FEATURES.md) and [Profile Tracking guide](PROFILE_TRACKING.md).

## Reproduce locally and contribute

```sh
git clone https://github.com/developers-universe-1/agentic-demand-engine.git
cd agentic-demand-engine
npm ci
npm run demo:intent
npm run demo:monitor
npm run demo:profiles
```

Use Node.js 22+. The demos create temporary synthetic data and clean it up; no provider credentials are needed. For the dashboard use the README's local setup. Source, lockfile, Dockerfile, Compose configuration and CI workflow are committed. Container runtime validation limits are documented in [VERIFICATION.md](VERIFICATION.md).

Run the full reproducible checks in [VERIFICATION.md](VERIFICATION.md). Open issues or contribute changes through [CONTRIBUTING.md](../CONTRIBUTING.md). Keep code and documentation under MIT, respect dependency licenses, and document provider costs and real feature limits.
