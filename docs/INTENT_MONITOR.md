# Intent Monitor: recurring evidence to local audiences

Intent Monitor repeatedly checks operator-registered JSON or public RSS/Atom feeds, evaluates buyer criteria and context, and saves matching evidence to a local audience. Software and local processing are free under MIT. No paid model or data-provider account is required for the local demo.

## No-key demo

```sh
npm ci
npm run demo:monitor
```

The synthetic demo creates a temporary source file and monitor, starts a worker tick, adds another buyer, repeats the check, verifies zero duplicate deliveries, reads the two-person audience and pauses. Temporary data is removed afterward. No external request is made.

## Real local setup

```sh
cp .env.example .env
mkdir -p monitor-feeds
cp examples/monitor-sources.json monitor-feeds/sources.json
node -e 'require("fs").writeFileSync("monitor-feeds/feed.json", "[]\n")'
```

Set DEMAND_MONITOR_SOURCES in .env to the absolute path of monitor-feeds/sources.json. Set DEMAND_DATA_DIR to one private persistent directory shared by your web server, CLI and worker. Set DEMAND_API_TOKEN if you use the dashboard or HTTP API. Use Node.js 22+ and npm ci.

Source registrations are operator configuration, not tool arguments. Agents select source IDs; they cannot register arbitrary paths or URLs. A file source path is relative to its registry file. Feed files contain a JSON array of normalized prospect records, up to 500 people and 20 signals each, within 2 MB. Update files with an atomic rename when possible; malformed input is reported as source failure without advancing its cursor.

Each record uses the Intent Search prospect fields plus optional company_domain. Signals add context: first_party, company_event or unknown (the default). Every signal still requires text, source_url, published_at and a stable id. Source context is a supplied declaration, not independent author verification. Do not label third-party text first_party without evidence.

Create a monitor through the dashboard at /dashboard/intent-monitors or invoke create_intent_monitor with a config object matching examples/monitor-config.json. Preview it first. It starts paused. Review the source list and filters, then call resume_intent_monitor.

Run the separate worker in another terminal with the same checkout/environment:

```sh
npm run monitor:worker
```

For a single due-work pass, suitable for an operator-managed scheduler:

```sh
npm run monitor:worker -- --once
```

Merely running Next.js or opening an MCP connection does not start background monitoring. A running worker checks due work every 15 seconds, but each monitor defaults to hourly collection and a 12-hour deeper backfill. A schedule is not a guarantee of source freshness or detection latency. Stop the foreground worker with Ctrl+C; an in-progress bounded fetch can take time to finish. Use a service manager for an always-on deployment.

## Public RSS/Atom sources

A registry entry can instead specify type=rss, a label, category and public HTTPS url. The adapter fetches and parses RSS/Atom with a bounded response; it does not crawl the linked pages. It supports public IPv4 addresses, rejects private/reserved destinations, pins the validated DNS address, requires HTTPS without embedded credentials/custom ports, and follows no redirects. Limits: 2 MB, 500 entries, a 5-second DNS timeout and a 15-second request timeout. DTD/entity declarations are rejected.

Entries missing a usable HTTP(S) link, publication date or text are skipped and counted. Missing publication times are never replaced with the current time. Feed categories (posts/jobs/news/events/launches/general) describe operator configuration, not automatic platform support.

By default, RSS entries have unknown authorship/context and are attributed to an unverified feed entry, not an invented person. They do not automatically become prospects. For a genuinely single-subject feed, the operator may supply an explicit subject object (person_id, name and known buyer fields) and context. Do not apply one person's identity to a mixed-author feed. Unknown context goes to review when other matching conditions pass.

No social-platform credentials, scraping Actors, browsing-history sources, private search activity or paid collection adapters are included. A human can arrange an authorized external export and push its normalized records via run_intent_monitor_once, or update a registered JSON feed. Existing provider usage remains separately billed by that provider. Only connect RSS endpoints the operator is authorized to poll and whose access terms/costs they understand.

## Matching and context review

Keywords are case-insensitive substrings with OR semantics. Exclusions take priority. Buyer fit reuses the existing title/industry/company-size rules; absent attributes are not invented. A configured positive fit threshold rejects unknown or weaker fits.

Buyer-request monitors look for help requests, switching tools or problem statements. Company-event monitors instead look for hiring, funding, launches or expansion. A hiring announcement is not automatically a direct software-buying request. Advertising, common recruiter/third-party wording and negative intent patterns are rejected before delivery.

Automatic acceptance requires declared appropriate context plus matching first-person wording. Otherwise eligible evidence enters a review queue. A human or authorized calling agent may approve/reject it with a reason. Approval cannot override excluded or unqualified evidence. Scores are rule outputs, not calibrated buying probabilities. No semantic model is executed, so nuanced language still requires review.

## Persistence, overlap and recovery

Additive SQLite tables preserve existing searches/audiences. They store monitor revisions, schedules, source cursors, failures/retry times, original evidence, review decisions, run summaries and a delivery outbox.

- Each active monitor is protected by a two-minute lease. Competing workers cannot run it simultaneously. Expired leases can be recovered; stale work cannot commit after an edit, pause or replacement lease.
- Events and source cursor advances commit together. Failures leave the last successful cursor intact. Retries use exponential backoff with source-health visibility; healthy sources may continue.
- Normal polling revisits up to a 24-hour overlap behind each cursor within the normal lookback (default seven days). The deeper pass revisits a wider window (default 30 days). Late evidence outside these windows can be missed; bounded feeds may also omit older items.
- Equivalent normalized URLs/text are deduplicated across sources within a monitor revision. Stable profile URLs establish person identity; otherwise IDs are source-scoped. Names alone never merge people. Distinct posts by one person remain separate events but one audience row.
- Editing uses expected_revision and creates a new paused revision, invalidates in-flight work and cancels old pending deliveries. The new revision may reevaluate the same evidence with new rules. Its earlier decisions remain history.
- Matched evidence is queued, then audience updates and delivery acknowledgments commit atomically. A restart recovers pending deliveries. Repeated processing does not duplicate an audience insertion for the same event.
- Audiences retain the current 500-person limit. If full, deliveries stay pending; change the destination/configuration and recheck the appropriate window rather than silently dropping signals.

Exclusions cover raw/canonical person IDs, canonical profile URLs, exact company names, company domains/subdomains and wording. They apply across the monitor's sources and are rechecked before delivery. Updates remove excluded monitor-owned audience rows. Manually saved entries or entries still owned by another monitor are not silently deleted; exported copies are outside the monitor's control. Reliable cross-source exclusion requires stable identity/profile/domain data.

Pause stops future collection/delivery and invalidates in-flight collection, but it does not erase already delivered history. Rejecting an already delivered event requires adding an appropriate exclusion instead of silently changing a previously exported audience. Current review tools reject events from older monitor revisions.

## Agent tools

preview_intent_monitor, create_intent_monitor, update_intent_monitor, list_intent_monitors, pause_intent_monitor, resume_intent_monitor, run_intent_monitor_once, get_intent_monitor, list_intent_monitor_events and review_intent_monitor_event are exposed through MCP, authenticated REST and the JSON CLI. Exact schemas are generated in agent-tools.json; defaults are represented as optional inputs.

get_intent_monitor exposes schedules, leases, source cursors, retry/failure state, pending deliveries and recent runs. list_intent_monitor_events separates matched, review, rejected and blocked evidence. Saving to an audience is the only automatic delivery: no notifications, outreach, CRM writes or paid jobs are performed.

## Containers

The web image and separate monitor-worker build target are provided. For Compose, prepare .env and monitor-feeds/sources.json/feed.json as above, then run docker compose up --build. The services share a persistent demand-data volume and mount operator feeds read-only. The web port binds to localhost by default. Application/worker tests cover the standalone build; validate Docker/Compose on your own host before relying on it in production.

The database contains prospect evidence and is not encrypted. Use one operator per data directory, keep it private, back it up appropriately, and run on a local filesystem supporting SQLite locks. Ephemeral serverless storage is unsuitable for durable monitoring. There is no automatic data-retention deletion; stop all processes before intentionally deleting the data directory.
