# Profile engagement tracking

Track the people reacting to or commenting on selected profiles' posts, using authorized normalized JSON snapshots. This is free MIT software with local SQLite storage, a dashboard, 11 MCP/REST/CLI tools and a portable agent skill. No paid model or software subscription is required. Optional data providers and hosting can charge.

## Try it without keys

```sh
npm ci
npm run demo:profiles
```

The synthetic demo uses temporary files, imports a reaction, revisits the same post for a changed reaction and a new comment, checks deduplication, creates an unsent draft, backfills, and retracts removed engagements. It runs the actual worker tick and makes no external requests. Temporary storage is removed afterward.

For the interface, set your own DEMAND_API_TOKEN in .env, run npm run dev and open `/dashboard/profile-trackers`. The token stays in page memory. Prefilled data is labeled synthetic. Create paused → activate → import snapshot → inspect engagers → review draft. The configuration editor supports all filters; saving pauses and requires the current revision. Inspect source health/history before relying on fresh results.

## Agent workflow and tools

Discover exact input schemas in [agent-tools.json](../agent-tools.json), MCP tools/list, GET /api/tools or the CLI's --list. All interfaces share validation and handlers. Authenticated REST uses POST /api/tools with `{ "name": "tool_name", "arguments": {} }` and the operator's DEMAND_API_TOKEN bearer credential. MCP stdio and local CLI do not require that HTTP token.

| Tools | Purpose |
| --- | --- |
| suggest_profiles | Rank supplied profile candidates by topic and a timestamped sample of engagers. No live discovery or inferred follower demographics. Topic-only matches are labeled. |
| create_profile_tracker | Persist explicit criteria and selected profiles, initially paused. |
| update_profile_tracker | Replace settings with expected_revision; pause, invalidate in-flight work and detach only this tracker's audience contribution. |
| list_profile_trackers / get_profile_tracker | Inspect configuration, schedule, source health, pending audience changes, runs and edit/removal history. |
| pause_profile_tracker / resume_profile_tracker | Control collection eligibility. A worker process is still needed for recurring checks. |
| sync_profile_tracker_once | Import supplied snapshots or refresh registered sources. Revisits posts and reconciles local audiences. |
| backfill_profile_tracker | Import up to 100 posts within the last 90 days. No paid collection job is started. |
| get_profile_engagers | Page through current fit, strength, evidence, source provenance and decisions; optionally include unqualified/inactive people. |
| draft_engagement_outreach | Return a review-required, unsent draft from current eligible evidence with correct author attribution. |

A supplied request guides the calling agent; it is not interpreted by an embedded semantic model. Agents should translate prose into explicit criteria and topic keywords. See [selection guide](AGENT_SELECTION.md) and [portable skill](../skills/profile-tracking/SKILL.md).

## Data contract

See [configuration](../examples/profile-config.json), [source registry](../examples/profile-sources.json), and [synthetic batch](../examples/profile-batch.json). Replace example timestamps with actual observation/publication times; do not relabel stale evidence as fresh.

- Each batch has observed_at and up to 100 posts / 1,000 total engagements; up to 200 engagements per post. Each post has stable post_id, author_profile_url, canonical post_url, text and published_at. deleted defaults false.
- Each engagement has kind=reaction or comment, an engager with stable engager_id, optional verified profile_url and supplied buyer attributes, optional occurred_at, and state=active or removed. Comments require a stable engagement_id or comment_url and their own text when active. Do not put post-author text in comment_text.
- One reaction per person/post is upserted even when its type changes. Comments use stable source IDs or canonical comment URLs, so edits update evidence without duplicate leads. Source IDs and comment URLs are aliased when supplied together. Independent provider IDs without a shared comment URL cannot be assumed to identify the same comment.
- Missing occurred_at remains null; first observation is labeled as the recency fallback. Attribute observation times are retained. Future observations and engagements occurring after observation are rejected.
- engagements_complete defaults false. Omitted engagements remain active in partial snapshots. Set true only for a fully enumerated, unfiltered snapshot of that post's engagements for this source. Missing records in a newer complete snapshot become removed for that source; older snapshots cannot resurrect them. Explicit removals work with partial snapshots. Upstream pagination and historical collection are the adapter's responsibility.
- Use a consistent provider namespace for stable engager IDs. Canonical profile URLs can link identities across sources. Names are never identity keys. An ID/URL disagreement rejects that source's batch without advancing its cursor. Fix upstream identity evidence before retrying; there is no automatic name-based merge or identity-resolution UI.
- Post edits/deletions and comment changes/removals retain prior content in local audit history. Post edits invalidate older engagement context until it is refreshed. Sources must report truthful observation timestamps; conflicting records at the same timestamp are rejected or held for review.

## Register authorized feeds

No native LinkedIn/X/social scraper, account login, follower database or paid Actor launcher is included. Two adapters are implemented: operator-owned JSON files and registered public HTTPS JSON. Both use the exact batch contract. Existing Apify data may be read through get_apify_dataset separately; map post author, engager, comment text, stable IDs, timestamps and completeness explicitly. Different Actors return different shapes, so raw dataset rows are not automatically compatible. Other third-party exports work through the same contract.

Copy examples/profile-sources.json into a private profile-feeds/sources.json, write a normalized feed file beside it, and set an **absolute** DEMAND_PROFILE_SOURCES path in .env. Tool arguments select source_ids, never register paths/URLs. For manual supplied batches the registry is optional.

```sh
mkdir -p profile-feeds
cp examples/profile-sources.json profile-feeds/sources.json
cp examples/profile-batch.json profile-feeds/engagements.json
# Update the synthetic example dates or replace with authorized records.
# Set DEMAND_PROFILE_SOURCES=/absolute/checkout/profile-feeds/sources.json in .env.
# Set DEMAND_DATA_DIR=/absolute/persistent/directory if needed.
npm run profiles:worker
```

The example registry uses namespace=your-provider. Change it consistently for your upstream provider. For HTTPS use `{ "id":"authorized-feed", "namespace":"your-provider", "label":"Authorized JSON", "type":"https_json", "url":"https://your-public-host.example/normalized.json" }`. HTTPS permits port 443, pins public IPv4 DNS results, rejects private addresses, credentials and redirects, and bounds time/response size to 15 seconds / 2 MB. DNS resolution is bounded separately to 5 seconds. No arbitrary headers or remote credentials are supported; use a local upstream bridge when a provider needs authentication. Do not put secrets in feed URLs.

The monitor worker now handles both Intent Monitors and Profile Trackers; profiles:worker is an alias, so one process is enough. It ticks every 15 seconds; each tracker defaults to a 60-minute interval (minimum 15 minutes). --once performs one tick. Web, MCP, CLI and worker must share the same data directory and registry. Opening MCP or a dashboard does not start a worker.

For Compose, prepare both monitor-feeds/sources.json and profile-feeds/sources.json (use [] for unused registries), copy .env.example to .env and set a secret before docker compose up --build. Both services share the SQLite volume and read-only feed mounts. Container runtime verification limitations are in [VERIFICATION.md](VERIFICATION.md).

## Fit, strength and audience semantics

Fit is equal-weight substring matching against explicit title, industry and company-size criteria. Missing fields score as missing, not invented values; entirely unknown fit never auto-qualifies. Attributes older than max_profile_age_days (default 90) are excluded from fit. Exclusions match stable/raw person IDs, canonical profiles, exact companies and company domains/subdomains. Unknown excluded attributes cannot establish a match.

Strength uses comment=50 or reaction=20, up to 20 points for recency, 10 for a configured topic match, and up to 20 for engagement on additional distinct posts, capped at 100. Topic keywords match post text; all configured filter groups apply together. Default thresholds are fit 60 / strength 20. This transparent heuristic measures engagement, not a purchase probability. Negative/dissenting comments hold a person for review; promotional comments do not qualify. Rules can misread nuance and have no semantic model.

explicit_intent appears only when the engager's **own eligible comment** contains a first-person/direct request and request keywords (and a configured topic when present). It retains the original quote/link and requires review. A post author's request is never assigned to a reactor. Reactions alone have explicit_intent=null.

Current evidence is limited to the engagement_window_days (default 30) and posts within the last 90 days. Regular refresh imports posts within recent_post_days (default 14); increase it up to 90 or backfill older posts to collect late engagement. Unknown occurrence times use first observation without renewing that time on every unchanged poll. A genuine removal/reactivation resets first observation. Source adapters should revisit recent posts instead of fetching only new post IDs.

Qualified people enter the named saved audience, deduplicated by stable identity or canonical profile URL. Read it with get_intent_list. Profile rows have **kind=profile_engager**, fit_score, engagement_strength, explicit_intent and evidence; they intentionally have no numeric intent_score. Consumers must inspect kind rather than assume every saved audience row is an Intent Search result. Other existing tools' signal-intent behavior is unchanged.

A person remains qualified if another eligible event still exists. Multiple profile trackers share ownership; a retraction removes only the responsible contribution and recomputes the row. Manual/monitor-owned rows are preserved without replacement. There is no automatic CRM synchronization or sending.

## Reliability and limits

SQLite transactions persist source claims, provenance, audit and a local audience outbox. A two-minute token-fenced lease prevents competing commits. Pause/settings changes invalidate in-flight collection. Bad sources roll back independently and do not advance cursors; failures use exponential retry capped at one day. Other sources can still succeed. Reconciliation rechecks recency, exclusions and fit, including unchanged polls. A crash after ingestion leaves audience work recoverable on the next active worker tick. A paused tracker stops reconciliation as well as collection; it does not erase its existing audience. Inspect freshness before use.

Newest observed source evidence wins for an event; equally fresh conflicting claims require review. An active independent source can retain an event removed by another source. Different provider timestamps are claims, not independently verified facts. Upstream access, permissions, rate limits, correct mapping, completeness and timeliness remain the operator's responsibility.

Bounds: 20 profiles/tracker, 5 sources/tracker, 50 registered sources, 500 audience rows, 100 trackers polled/tick, 1,000 pending audience changes drained per call. Full audience additions stay pending; inspect health and free capacity. Single-operator local storage only; history is not automatically pruned and no multi-tenant access control or production SLA is provided. Back up/restrict the data directory. Do not commit real prospect feeds or credentials. No keys are needed for the demo.
