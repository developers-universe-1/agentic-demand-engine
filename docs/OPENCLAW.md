# OpenClaw integration

The repository includes a portable skill in `skills/intent-search`. It declares its runtime requirements and explains when to use the tools, what data is needed and which operations persist data. It is not a ClawHub listing or an official endorsement.

## Install

Install the application using a Node.js 22+ runtime and keep that same runtime for subsequent application commands, because SQLite includes a native module:

```sh
git clone https://github.com/developers-universe-1/agentic-demand-engine.git
cd agentic-demand-engine
npm ci
npm run demo:intent
```

With your own installed OpenClaw CLI, install the local skill:

```sh
openclaw skills install ./skills/intent-search
openclaw skills info intent-search
```

The CLI's own Node.js requirement may be newer than this application's minimum; use a runtime supported by your installed OpenClaw version. A skill install copies instructions, not this repo's npm dependencies. Tell the agent the absolute path to your installed application checkout. If a Gateway is running, refresh/start a new session according to your host configuration. No Gateway credentials are needed for this application's local CLI.

A workspace opened at this repository can also discover its `skills/` directory. Moving only the skill to another workspace does not install the application. No curl-to-shell or remote execution installer is provided.

## Invocation

```sh
npm --prefix /absolute/path/agentic-demand-engine run tool --silent -- --list
npm --prefix /absolute/path/agentic-demand-engine run demo:intent --silent
npm --prefix /absolute/path/agentic-demand-engine run tool --silent -- plan_intent_search --file /absolute/path/plan.json
```

Use --stdin for argument JSON when the host supports passing stdin. Never embed evidence text in an executable shell string. The skill can alternatively use already-connected MCP tools; it does not assume that every OpenClaw version natively accepts another client's MCP configuration.

Suggested human request:

> Use intent-search with my local checkout and this authorized JSON export. Find founders requesting outbound help, show your interpreted filters, and save the matching evidence to a local audience. Do not contact anyone.

## Validation scope

The skill passes the skill frontmatter validator and was accepted by the OpenClaw 2026.12.7 local-directory installer in an isolated state directory. Gateway execution was not tested because that environment has no Gateway credentials. CLI invocation, the synthetic demo and MCP/HTTP tools are tested separately. No ClawHub registration or marketplace security scan is claimed.

Official format and install references: [Skills CLI](https://docs.openclaw.ai/cli/skills), [skill format](https://docs.openclaw.ai/clawhub/skill-format). Check your installed CLI help for version-specific behavior.

## Recurring monitoring skill

Install the separate skill with `openclaw skills install ./skills/intent-monitor`. Its setup and operational boundaries are in docs/INTENT_MONITOR.md. It uses the same CLI/MCP tools and requires a separately operated worker for recurring checks. Skill installation alone does not activate monitors or create a service.

The intent-monitor skill also passed frontmatter validation and the OpenClaw 2026.12.7 isolated local-directory installer. The test Gateway was not connected; no live Gateway execution or marketplace listing is claimed.

## Profile tracking skill

Install with `openclaw skills install ./skills/profile-tracking`. It selects the same MCP/CLI tools, documents authorized normalized feeds, and keeps post-author evidence separate from engagers. Try `npm run demo:profiles` after application installation. Recurring checks need a separately operated shared worker; skill installation alone starts nothing. No marketplace listing or live Gateway execution is claimed.
