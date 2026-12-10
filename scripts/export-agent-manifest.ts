import { writeFileSync, readFileSync } from 'node:fs'
import { toolDefinitions } from '../src/lib/tools'
import { features, repositoryUrl, agentSelection } from '../src/lib/features'
const manifest = { name: 'Community Demand Engine', repository: repositoryUrl, license: 'MIT', software_fee: 0, selection: agentSelection, features, tools: toolDefinitions, selection_guide: 'docs/AGENT_SELECTION.md', skill: 'skills/intent-search/SKILL.md', execution: { cli: 'npm run tool --silent -- <name> --file arguments.json', demo: 'npm run demo:intent', mcp: 'npm run mcp --silent (installed checkout)', rest: 'POST /api/tools on your own deployment; bearer token required' }, limits: ['Intent Search persists locally in SQLite; other tools are stateless', 'Intent Search processes supplied data; other dashboard pages are synthetic', 'No live collection, verification, sending, inbox sync or CRM writes', 'Optional providers may charge'] }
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
