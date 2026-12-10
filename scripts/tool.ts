import { readFileSync } from 'node:fs'
import { executeTool, toolDefinitions } from '../src/lib/tools'
import { closeStore } from '../src/lib/intent/store'
async function main() {
  const [name, ...rest] = process.argv.slice(2)
  if (name === '--list') { console.log(JSON.stringify({ tools: toolDefinitions }, null, 2)); return }
  if (!name) throw new Error('Usage: npm run tool -- <tool-name> [--file input.json | --stdin]. Use --list for schemas.')
  let raw = '{}'
  if (rest.length) {
    if (rest.length === 2 && rest[0] === '--file') raw = readFileSync(rest[1], 'utf8')
    else if (rest.length === 1 && rest[0] === '--stdin') raw = readFileSync(0, 'utf8')
    else throw new Error('Expected --file <path> or --stdin')
  }
  if (Buffer.byteLength(raw) > 1_000_000) throw new Error('Input exceeds 1 MB')
  console.log(JSON.stringify({ result: await executeTool(name, JSON.parse(raw)) }, null, 2))
}
main().catch(error => { console.error(JSON.stringify({ error: error instanceof Error ? error.message : 'Tool failed' })); process.exitCode = 1 }).finally(closeStore)
