import { writeFileSync, readFileSync } from 'node:fs'
import { toolDefinitions } from '../src/lib/tools'
import { features, repositoryUrl } from '../src/lib/features'
const manifest = { name: 'Community Demand Engine', repository: repositoryUrl, license: 'MIT', software_fee: 0, features, tools: toolDefinitions, execution: { mcp: 'npm run mcp --silent (installed checkout)', rest: 'POST /api/tools on your own deployment; bearer token required' }, limits: ['Stateless: caller manages persistence', 'Dashboard is synthetic', 'No live collection, verification, sending, inbox sync or CRM writes', 'Optional providers may charge'] }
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
