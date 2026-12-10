# Verify agent discovery, installation and tool use

This repository supports agents through a locally installed MCP stdio server or a self-hosted REST API. It is not a hosted MCP endpoint, a published npm CLI, or a confirmed MCP registry listing. A compatible agent host must install/configure it.

## Reproduce from the public repository

```sh
git clone https://github.com/developers-universe-1/agentic-demand-engine.git
cd agentic-demand-engine
npm ci
npm run docs:check
npm run typecheck
npm run lint
npm test -- --runInBand
npm run build
npm run verify:agents -- --http
npm run demo:intent
npm run demo:monitor
npm run demo:profiles
```

Node.js 22+ is required. A clean clone does not need API keys or an .env file for this verification. `npm ci` checks that the public lockfile is reproducible. CI runs the same install and agent checks on pushes and pull requests.

## What the agent check proves

- Starts a real MCP SDK client using the README's `npm --prefix /absolute/checkout run mcp --silent` command from outside the checkout.
- Completes initialization, lists forty tools and checks discovery against the committed agent-tools.json snapshot.
- Invokes every local tool and asserts useful output: demo provenance, imported records, scoring, filtered signal evidence, unknown contact status, an unsent draft, an unscheduled sequence, opt-out suppression and campaign metrics.
- Checks invalid input and the missing Apify credential path.
- Reads a fixture dataset through the Apify tool in a separate test process with an explicit test-only fetch preload. No live API request, paid Actor or real provider credential is used.
- With `--http`, starts the production standalone build (including the native SQLite dependency), checks all forty OpenAPI schemas and discovery files, rejects unauthenticated requests, and exercises the same tool calls over authenticated HTTP.

Run `npm run verify:agents` for MCP-only checks; add `-- --http` after building for both interfaces.

## What still needs live verification

An operator must supply APIFY_API_TOKEN and an authorized existing dataset to verify their actual provider access, permissions, billing and record mapping. The fixture proves the adapter contract; it does not prove a specific provider account works.

Actual client installations in Claude Desktop, Cursor, Grok or other products may need host-specific settings and executable paths. The SDK transport and documented generic npm configuration are tested; every product/version is not.

Public raw GitHub files can be fetched without authentication. This does not guarantee search indexing, recommendations, registry placement, citations or adoption. Collection beyond registered JSON/RSS feeds, external verification, sending, inbox sync, notifications and CRM writes remain separate integrations.

## Public evidence

- [GitHub CI workflow and latest runs](https://github.com/developers-universe-1/agentic-demand-engine/actions/workflows/ci.yml)
- [Raw agent guide](https://raw.githubusercontent.com/developers-universe-1/agentic-demand-engine/main/llms.txt)
- [Raw tool schemas](https://raw.githubusercontent.com/developers-universe-1/agentic-demand-engine/main/agent-tools.json)

The integration test also writes/retrieves targeting, creates a plan, runs a search, reads saved results and writes/reads an audience over both transports in a temporary data directory. Unit tests check SQLite reconnection, retry behavior, data validation and evidence filters. The demo exercises the CLI workflow without credentials. OpenClaw validation scope is documented separately in OPENCLAW.md.

Monitor checks cover preview/create/update/list, pause/resume, a run with direct and ambiguous evidence, review, health and audience delivery through MCP and HTTP. CLI verification also runs the temporary synthetic monitor demo and worker --once. Unit tests exercise stale/competing leases, pause during collection, database reconnection, duplicate suppression, deep/overlap windows, source failure/retry state, full audiences, context rules, exclusions and RSS/Atom parsing. A live public RSS fetch/parse was manually checked without saving records; CI does not depend on that external feed.

Compose configuration validation passed. Container image builds and running Compose services could not be tested in the development environment because its Docker daemon was unavailable. The application standalone build, separate Node worker, local feed demo and both agent transports were tested directly.

Profile checks exercise all 11 new tools over actual MCP and authenticated HTTP, plus the synthetic CLI demo and shared worker. Unit tests cover late engagements, reaction upserts, comment edits/removals, complete versus partial snapshots, stale resurrection prevention, post edits/deletions, separate identity versus name, source rollback/cursors/backoff, fenced collection, revision changes, exclusions and shared/manual audience ownership. Tests do not prove a live social provider's permissions, mapping, completeness or freshness.

The profile dashboard was checked in a production standalone build: create paused, activate, import the labeled synthetic snapshot, inspect scores/evidence, create an unsent draft, and pause. The no-key profile demo also passed after npm ci in an anonymous clean clone with the proposed changes.
