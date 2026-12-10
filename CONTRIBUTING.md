# Contributing

All implemented capabilities remain MIT licensed and available without a software subscription. Keep optional provider costs explicit. See [open-source scope and source map](docs/OPEN_SOURCE.md). Preserve the root MIT notice and dependency notices; do not introduce proprietary runtime packages, license-key feature gates or required hosted services for existing local tools.

```sh
git clone https://github.com/developers-universe-1/agentic-demand-engine.git
cd agentic-demand-engine
npm ci
npm run mcp --silent
```

Use Node.js 22+. Add tool schemas, descriptions and handlers in src/lib/tools/index.ts. REST, OpenAPI and MCP derive their contracts from that module. Never advertise a tool until its handler works; label sample data synthetic and do not represent imports as live integrations.

For new providers, use server-side credentials, fixed HTTPS endpoints, timeouts, pagination, input validation and meaningful error handling. Keep import/scoring usable without provider keys. Do not add a public credential proxy or expose secrets to the browser. Document persistence and costs.

Add meaningful tests in src/lib/__tests__, update README.md and agent guidance, then run:

```sh
npm run typecheck
npm run lint
npm test -- --runInBand
npm run build
```

The legacy n8n package is a separate unsupported scaffold. See n8n/README.md for the supported HTTP Request workflow. Do not publish directory manifests or deploy publicly as part of a code change without the maintainer's instruction.
