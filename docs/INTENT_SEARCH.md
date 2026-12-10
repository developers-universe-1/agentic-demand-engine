# Intent Search: local evidence to a saved audience

Ask your agent: **Find software founders who recently asked for outbound help, show the evidence, and save the strongest fits.**

Community Demand Engine turns the agent's explicit interpretation into a stored search plan, searches supplied records, scores fit and intent separately, and saves selected people. All local operations are free and make no provider calls.

## Try it without credentials

```sh
npm ci
npm run demo:intent
```

The demo uses four fictitious prospects. It finds one matching founder, excludes a negative statement and an old signal, applies buyer filters, and saves/reads an audience in a temporary SQLite directory. The directory is removed when the demo exits.

## Tools

| Tool | Behavior | State |
| --- | --- | --- |
| `save_targeting` | Save a named set of title, industry and company-size filters | Persistent write; same ID replaces the profile |
| `get_targeting` | Read that profile | Read |
| `plan_intent_search` | Show and save the interpreted request, keywords, exclusions, sources, time range, thresholds and result limit | Creates a new immutable plan |
| `run_intent_search` | Search a batch of supplied prospects against the plan | Saves one completed run per plan |
| `get_intent_search` | Read a page of results | Read |
| `save_intent_results` | Merge selected person IDs into a named list without duplicates | Persistent write |
| `get_intent_list` | Read the saved audience with evidence | Read |

The same tool names work through MCP, REST and the JSON CLI. Inspect exact inputs with `npm run tool --silent -- --list` or the root agent-tools.json.

## Agent interpretation and search rules

The calling agent translates the human's natural-language request into explicit filters. The plan preserves the request and shows the filters for review. Without explicit keywords, the engine uses a quoted phrase or a small set of intent phrases. It rejects requests it cannot interpret; it does not infer arbitrary buyer attributes from prose.

Each prospect requires person_id, name and 1–20 signals. Optional buyer fields are title, company, industry, companySize and profile_url. Every signal needs id, text, HTTP(S) source_url and published_at. The optional source is linkedin, reddit, x, web or import. Source labels are supplied provenance, not a claim that the engine accessed those platforms.

- Keywords match case-insensitive substrings, using OR. Exclusions take priority.
- A signal also needs a recognized help request, switching, hiring or problem phrase. Matching a topic alone is insufficient. Limited negation rules conservatively reject negative statements. These heuristics can miss nuance and require human review.
- Default window: the last 30 days. Future evidence and evidence outside the plan's inclusive window are excluded. Source filtering is optional.
- Fit uses equal-weight title/industry/company-size groups. Missing values earn zero. With no buyer criteria, fit is unknown (null); a positive minimum fit threshold requires criteria.
- Intent starts at 60 for a recognized category, adds up to 20 for matched keywords and up to 20 for recency. Each person uses their highest-scoring evidence. Rank averages fit and intent when fit is known, otherwise uses intent alone. These are explainable rules, not calibrated probabilities.
- Max 500 prospects per run, max 500 saved people per list. IDs must be stable and unique; merge a person's signals before submitting duplicate person IDs. Results are truncated at the plan's limit; create a higher-limit plan if needed.

## CLI example

```sh
npm run tool --silent -- plan_intent_search --file examples/intent-plan.json
```

Save the returned plan_id. Invoke run_intent_search with a JSON file containing that plan ID and the records array. Tools print JSON to stdout and errors to stderr, with nonzero exit status on failure. Use `--stdin` instead of `--file` to avoid putting prospect text in shell commands.

## Persistence and repeat runs

SQLite data lives in DEMAND_DATA_DIR or `.data/intent.sqlite` in the checkout. Targeting, interpreted requests, matching evidence, completed runs and selected audiences persist locally. The database is not encrypted. Keep the directory private, back it up as appropriate, and use separate directories/deployments for separate operators. This is a single-operator application, not a multi-tenant service.

Repeating a run with the exact same normalized records returns the saved run. Different records require a new plan. Targeting is snapshotted at planning time. Updating a saved targeting profile does not change an existing plan. Identical list selections do not duplicate people. A later save for the same person replaces that person's stored result/evidence with the selected run's version.

Runs complete synchronously within a bounded batch. Intent Search itself has no background execution or mid-run cancellation. For recurring JSON/RSS checks, use the separate Intent Monitor worker described in INTENT_MONITOR.md. Arbitrary live crawling, paid execution, provider enrichment and automatic campaign sending are not included. Cost shown by a plan is zero because it only processes supplied records. Any future paid adapter must add enforceable budgets and human approval before being exposed.

To use an existing Apify dataset, call get_apify_dataset separately with your own account, then explicitly map its fields and timestamps to prospect records. Provider usage may charge; this release does not launch Actors or promise a provider spending cap.

## Dashboard

Run npm run dev and open /dashboard/intent-search. The operator configures DEMAND_API_TOKEN server-side and enters it only on a deployment they control. The form shows explicit criteria, reviews a zero-cost plan, searches supplied JSON and saves the results. It starts with clearly labeled synthetic records. Other dashboard pages remain synthetic demonstrations.

For containers, mount a persistent writable volume at DEMAND_DATA_DIR. SQLite needs a local filesystem shared by this operator's processes; do not use ephemeral serverless storage for durable audiences. Stop all application processes before intentionally deleting the entire data directory.
