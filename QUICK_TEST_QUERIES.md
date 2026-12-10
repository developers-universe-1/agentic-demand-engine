# Quick validation

Start with npm ci, npm run typecheck, npm test -- --runInBand, and npm run build.

For MCP, configure the local checkout as shown in README.md. Ask the host to list tools: expect get_lead_feed, get_watchlist, score_icp, import_records, get_apify_dataset. Ask for the demo watchlist: the result must state synthetic=true.

For REST, start npm run dev; inspect GET /api/tools and GET /api/openapi.json. POST /api/tools must return 503 without configured DEMAND_API_TOKEN, 401 with a wrong token, and a scored result with the correct token and valid input from README.md.

Use a supplied JSON record with title CTO and criteria titles=[CTO], industries=[SaaS]. Without an industry the score should be 50 and missing should contain industry. Empty criteria should fail.

Apify is optional. No live request is required for local validation. Supply an existing authorized dataset and server-side APIFY_API_TOKEN only when testing real reads. No Actor is launched by this project.
