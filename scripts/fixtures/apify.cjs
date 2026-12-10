// Test-only preload. Used solely by verify-agents.ts in isolated subprocesses.
if (process.env.DEMAND_TEST_PROVIDER !== 'fixture') throw new Error('Provider fixture requires explicit test mode')
const realFetch = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input))
  if (url.hostname !== 'api.apify.com') return realFetch(input, options)
  if (url.pathname !== '/v2/datasets/fixture-dataset/items' || options?.headers?.Authorization !== 'Bearer fixture-token') {
    throw new Error('Unexpected provider request in test')
  }
  return new Response(JSON.stringify([{ name: 'Fixture Person', title: 'CTO' }]), { headers: { 'Content-Type': 'application/json' } })
}
