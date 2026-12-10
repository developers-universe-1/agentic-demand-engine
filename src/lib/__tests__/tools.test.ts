import { executeTool, toolDefinitions } from '../tools'

describe('shared agent tools', () => {
  it('scores actual records, explains missing fields and does not invent contacts', async () => {
    const result = await executeTool('score_icp', { records: [{ name: 'Example', title: 'cto' }], criteria: { titles: ['CTO'], industries: ['SaaS'] } })
    expect(result).toMatchObject({ records: [{ icpScore: 50, matched: ['title'], missing: ['industry'] }] })
    expect(JSON.stringify(result)).not.toContain('email')
  })
  it('rejects empty criteria, unknown tools, and out-of-bounds provider input', async () => {
    await expect(executeTool('score_icp', { records: [{ name: 'A' }], criteria: {} })).rejects.toThrow('criterion')
    await expect(executeTool('toString', {})).rejects.toThrow('Unknown tool')
    await expect(executeTool('get_apify_dataset', { dataset_id: '../secret', limit: 501 })).rejects.toThrow()
  })
  it('marks demonstrations synthetic and keeps imports stateless', async () => {
    expect(await executeTool('get_lead_feed', {})).toMatchObject({ synthetic: true })
    expect(await executeTool('import_records', { provider: 'export', records: [{ name: 'A' }] })).toMatchObject({ persisted: false, contacts_verified: false })
    expect(toolDefinitions.map(tool => tool.name)).toEqual(expect.arrayContaining(['find_signals', 'assess_contacts', 'draft_outreach', 'plan_sequence', 'organize_inbox', 'campaign_analytics']))
  })
  it('reads only the fixed Apify endpoint, with bounded pagination and server-side authorization', async () => {
    const previous = process.env.APIFY_API_TOKEN
    process.env.APIFY_API_TOKEN = 'test-token'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => [{ name: 'A' }] } as Response)
    try {
      expect(await executeTool('get_apify_dataset', { dataset_id: 'abc123', limit: 1, offset: 2 })).toMatchObject({ next_offset: 3, untrusted_data: true })
      const [url, options] = fetchMock.mock.calls[0]
      expect(String(url)).toBe('https://api.apify.com/v2/datasets/abc123/items?format=json&clean=true&limit=1&offset=2')
      expect(options).toMatchObject({ headers: { Authorization: 'Bearer test-token' }, redirect: 'error' })
    } finally {
      fetchMock.mockRestore()
      if (previous === undefined) delete process.env.APIFY_API_TOKEN
      else process.env.APIFY_API_TOKEN = previous
    }
  })
})
