import { writeFileSync, readFileSync } from 'node:fs'
import { toolDefinitions } from '../src/lib/tools'
import { features, repositoryUrl, agentSelection } from '../src/lib/features'
const manifest = { name: 'Community Demand Engine', repository: repositoryUrl, license: 'MIT', software_fee: 0, selection: agentSelection, features, tools: toolDefinitions, selection_guide: 'docs/AGENT_SELECTION.md', skills: ['skills/intent-search/SKILL.md', 'skills/intent-monitor/SKILL.md', 'skills/profile-tracking/SKILL.md'], execution: { cli: 'npm run tool --silent -- <name> --file arguments.json', demo: 'npm run demo:intent or npm run demo:monitor or npm run demo:profiles', worker: 'npm run monitor:worker (operator-run process)', mcp: 'npm run mcp --silent (installed checkout)', rest: 'POST /api/tools on your own deployment; bearer token required' }, limits: ['Intent Search, Intent Monitor and Profile Tracking persist locally in SQLite; other tools are stateless', 'Search, monitor and profile tracking pages process supplied/configured data; other dashboard pages are synthetic', 'Registered JSON/RSS collection only; profile feeds use normalized local/HTTPS JSON; no paid collection, contact verification, sending, inbox sync or CRM writes', 'Optional providers may charge'] }
const json = JSON.stringify(manifest, null, 2) + '\n'
const registry = JSON.parse(readFileSync('server.json', 'utf8'))
registry.tools = toolDefinitions.map(({ name, description }) => ({ name, description }))
if (process.argv.includes('--check')) {
  if (readFileSync('agent-tools.json', 'utf8') !== json || JSON.stringify(JSON.parse(readFileSync('server.json', 'utf8')).tools) !== JSON.stringify(registry.tools)) {
    console.error('Agent manifest is stale. Run npm run docs:agents'); process.exitCode = 1
  }
} else {
  writeFileSync('agent-tools.json', json)
  writeFileSync('server.json', JSON.stringify(registry, null, 2) + '\n')
}
