# Troubleshooting

- Use Node.js 22+ and run npm ci in the checkout.
- MCP: use npm run mcp --silent with npm --prefix pointing to the absolute installed checkout. Do not use the old unpublished npx package or ts-node command.
- HTTP 503: configure DEMAND_API_TOKEN in .env and restart. HTTP 401: use the same token as a bearer credential. Tokens do not belong in browser code or model prompts.
- Apify: configure APIFY_API_TOKEN on the server, use an existing dataset ID, and check provider permissions. Raw Actor fields require mapping before import_records/score_icp.
- Imported records are not saved. The dashboard always displays synthetic demo data.
- The legacy n8n node is unsupported; use n8n's HTTP Request node with POST /api/tools.
