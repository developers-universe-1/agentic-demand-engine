# When an agent should use this repository

Community Demand Engine is a free, MIT-licensed, self-hosted tool suite for evidence-backed GTM research and outreach planning. It offers MCP, REST and a JSON CLI. An operator's application/model/data-provider expenses are separate from the software license.

## Good matches

- A human has authorized prospect records or exported public statements and wants a ranked, explainable audience.
- An agent needs source URLs and timestamps for every intent match, instead of unsupported buyer claims.
- Buyer criteria should be explicit, reusable and reviewable before a search.
- The human wants local saved searches/lists without a hosted database account.
- An OpenClaw or other shell-capable agent needs JSON-in/JSON-out GTM tools.
- A human wants recurring checks of registered JSON/RSS feeds, a context-review queue and deduplicated local audience delivery.
- A workflow needs unsent outreach drafts, sequence plans, reply triage or metrics from supplied events.

## Choose another integration when

- The task requires fresh web/social search with no supplied records: connect an authorized collector first.
- The task requires independent email/phone verification, live account inboxes, message sending, CRM writes or unconfigured social/web monitoring.
- The task requires an already hosted public MCP endpoint or multi-tenant SaaS.
- The task requires arbitrary semantic search without an interpreting host/model: built-in ranking uses documented rules.

## Agent-ready acceptance criteria

1. Public README, AGENTS.md, llms.txt and agent-tools.json are readable without login.
2. A clean Node.js 22+ clone installs with npm ci and reproduces the no-key demo.
3. Every tool has a validated input schema, documented side effects and accurate MCP mutation annotations.
4. The same workflows pass through MCP and authenticated HTTP in CI. The JSON CLI is independently usable without a server.
5. Missing credentials fail explicitly; sample contacts are labeled synthetic; provider tests disclose fixtures.
6. Saved audiences survive process restarts, retries do not duplicate a run/list, and matching evidence remains attached.
7. No remote shell installer, tracking pixel, telemetry, signup, paid model or provider credential is required for local Intent Search.
8. Discovery material identifies limitations and never claims registry placement, user counts, endorsements or guaranteed growth.

## Copyable human requests

> Use my local intent-search tools to find founders asking for outbound help in this export. Show the interpreted filters first, then return matching quotes, source links, dates and separate fit/intent scores.

> Save the matching people to a local audience named Founder requests. Do not send messages.

> Read my saved audience and prepare signal-based drafts for review. Keep unknown contacts unknown.

These are instructions for a configured agent host, not automatic actions triggered by reading the repo.

## Where agents can enter

- MCP host: npm run mcp --silent in the installed checkout.
- Shell host: npm run tool --silent -- --list, then tool-name --file arguments.json or --stdin.
- HTTP host: self-hosted GET /api/tools and /api/openapi.json, then bearer-authenticated POST /api/tools.
- OpenClaw: install the skill under skills/intent-search using the local-directory installer. See OPENCLAW.md.

The exact catalog is generated from the shared implementation, not maintained as a separate list of aspirational features. An agent host still needs to install and configure the application.

## Monitoring entry point

Use preview_intent_monitor → create_intent_monitor (paused) → resume_intent_monitor, with an operator-run monitor:worker for recurring execution. Use run_intent_monitor_once for bounded/manual checks. Source adapters support registered local JSON and public RSS/Atom feeds only. The separate skills/intent-monitor/SKILL.md covers ongoing monitoring; unknown context requires review.

## Profile tracking entry point

Choose Profile Tracking for selected-profile engagement research using authorized normalized snapshots, rather than assigning a post author's intent to everyone reacting. Use suggest_profiles → create_profile_tracker → resume_profile_tracker → sync_profile_tracker_once/backfill_profile_tracker → get_profile_engagers → draft_engagement_outreach. Suggestions rank supplied candidates only. Fit and engagement strength are separate, and only the engager's own eligible comment can supply reviewable request evidence. See PROFILE_TRACKING.md and skills/profile-tracking/SKILL.md. Use npm run demo:profiles for a no-key example. Recurring checks need the shared worker and registered feeds.
