# Human-to-agent workflow

Suggested human request:

> Use my local Community Demand Engine. Import the authorized JSON records I supply, score them against titles CTO or VP Engineering and industry SaaS, and return a table with scores and missing fields. Do not contact anyone.

1. Discover tools and input schemas through MCP `tools/list` or HTTP `GET /api/tools`.
2. Obtain human criteria and authorized data. For a demo, label every result synthetic. For live data, have the operator configure their provider account.
3. Read an existing Apify dataset if configured, or accept a JSON export from another provider. Apify records are raw; map fields explicitly into the import schema.
4. Validate records with `import_records`. Pass the returned records to `score_icp`; tools do not share saved state.
5. Return scores, matching rules, missing fields and source attribution. Fit scores do not verify contact information or imply buying intent.
6. Export results through the calling host. CRM delivery, outreach, notifications, scheduled monitoring and live contact enrichment need separate adapters and human authorization.

For Grok or any function-calling model, the host must implement HTTP calls or MCP connectivity and supply credentials outside model context. Register `/api/openapi.json` with compatible hosts. The HTTP endpoint is a REST API, not a remote MCP transport. `.well-known/agent.json` is a project discovery convention, not a guarantee that a platform will crawl it.

## Complete GTM tool suite

Read FEATURES.md and WORKFLOW_EXAMPLES.md in this directory. The root agent-tools.json contains exact schemas for all forty tools without starting a server. Use get_capabilities to inspect runtime feature boundaries. Drafts and sequence plans are not sent; inbox processing consumes supplied messages; analytics consumes supplied events.

Intent Search now saves targeting, interpreted plans, completed runs and lists locally. Read INTENT_SEARCH.md for a full plan→run→audience workflow. CLI access and an OpenClaw skill are included. Other workflow tools remain stateless.

Recurring monitoring is now supported for operator-registered JSON/RSS sources. See INTENT_MONITOR.md. Worker execution is separate from Next.js or MCP; source health, exclusions and review queues are exposed as tools. There is no automatic social crawl or paid collection.

For selected-profile engagements, read PROFILE_TRACKING.md and use skills/profile-tracking. Demo: npm run demo:profiles. No native social scraping or sending.
