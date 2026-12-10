# GitHub discoverability settings

The repository contains a search-oriented README, a feature catalog, JSON examples, root llms.txt, AGENTS.md and generated agent-tools.json. These help people and agent hosts understand the actual implementation without running a server.

GitHub About description:

> Free MIT Intent Search and GTM tools for AI agents. Evidence-backed prospect research, saved local audiences, MCP, REST, JSON CLI and a portable OpenClaw skill.

Relevant GitHub topics (20 or fewer):

`ai-agents`, `mcp`, `model-context-protocol`, `gtm`, `outreach`, `demand-generation`, `lead-generation`, `icp-scoring`, `buying-signals`, `sales-automation`, `campaign-analytics`, `apify`, `typescript`, `open-source`, `intent-search`, `openclaw`, `agent-skills`

The About description is configured on the public repository. The list above is a suggested topic set; some additions could not be applied because the GitHub topics API returned HTTP 500. Do not use a company homepage or claim a hosted product exists. Use the repository URL until a separate public deployment exists.

After publishing changes, verify GitHub renders README links, agent-tools.json is current, and all relative documentation links resolve. Search engines and agent retrieval systems decide what to index; repository metadata cannot guarantee discovery, citations, traffic or adoption.

For tool changes run `npm run docs:agents` and commit the generated manifest. CI checks drift with `npm run docs:check`. Keep the root and public llms.txt guides aligned. Do not add fake stars, usage counts, reviews, benchmarks or integration claims.
