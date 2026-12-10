# Legacy n8n node scaffold

The custom node in this directory predates the shared tool API and references unimplemented endpoints. Do not use or publish it as a working integration. It is excluded from the root application's TypeScript build and is not part of the supported runtime.

Use n8n's HTTP Request node instead:

- Method: POST
- URL: your deployment's `/api/tools`
- Authentication: bearer credential matching DEMAND_API_TOKEN
- JSON body: `{"name":"get_watchlist","arguments":{}}` (synthetic example)

Discover real tool schemas at GET /api/tools. Use score_icp or import_records for your own data. See the root README for inputs, provider costs and limitations.
