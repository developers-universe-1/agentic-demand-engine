import { tickProfileTrackers } from '../src/lib/profiles/engine'
import { tickMonitors } from '../src/lib/monitor/engine'
import { closeStore } from '../src/lib/intent/store'
let stopped = false
let wake: (() => void) | undefined
process.on('SIGINT', () => { stopped = true; wake?.() })
process.on('SIGTERM', () => { stopped = true; wake?.() })
async function main() {
  if (process.argv.slice(2).some(arg => arg !== '--once')) throw new Error('Usage: npm run monitor:worker -- [--once]')
  do {
    console.log(JSON.stringify({ at: new Date().toISOString(), runs: await tickMonitors(), profile_runs: await tickProfileTrackers() }))
    if (stopped || process.argv.includes('--once')) break
    await new Promise<void>(resolve => {
      const timer = setTimeout(() => { wake = undefined; resolve() }, 15000)
      wake = () => { clearTimeout(timer); wake = undefined; resolve() }
    })
  } while (!stopped)
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Worker failed'); process.exitCode = 1 }).finally(closeStore)
