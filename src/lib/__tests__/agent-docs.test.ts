import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { executeTool, schemas, type ToolName, toolDefinitions } from '../tools'
const root = resolve(__dirname, '../../..')
describe('GitHub agent discovery', () => {
  it('keeps the static schema catalog aligned with runtime discovery', () => {
    const manifest = JSON.parse(readFileSync(resolve(root, 'agent-tools.json'), 'utf8'))
    expect(manifest.tools).toEqual(toolDefinitions)
    expect(manifest.tools).toHaveLength(40)
    const monitorInput = manifest.tools.find((tool: { name: string }) => tool.name === 'create_intent_monitor').inputSchema.properties.config
    expect(monitorInput.required).not.toContain('interval_minutes')
    expect(monitorInput.required).toEqual(expect.arrayContaining(['name', 'request', 'criteria', 'keywords', 'audience_id']))
    expect(readFileSync(resolve(root, 'llms.txt'), 'utf8')).toBe(readFileSync(resolve(root, 'public/llms.txt'), 'utf8'))
  })
  it('validates and executes every documented workflow example locally', async () => {
    const markdown = readFileSync(resolve(root, 'docs/WORKFLOW_EXAMPLES.md'), 'utf8')
    const blocks = [...markdown.matchAll(/```json\n([\s\S]*?)\n```/g)]
    expect(blocks).toHaveLength(7)
    for (const block of blocks) {
      const call = JSON.parse(block[1]) as { name: ToolName; arguments: unknown }
      expect(() => schemas[call.name].parse(call.arguments)).not.toThrow()
      expect(await executeTool(call.name, call.arguments)).toBeDefined()
    }
  })
})
