import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { executeTool, toolDefinitions } from '../lib/tools'

const server = new Server({ name: 'community-demand-engine', version: '1.1.0' }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolDefinitions }))
server.setRequestHandler(CallToolRequestSchema, async request => {
  try {
    const result = await executeTool(request.params.name, request.params.arguments ?? {})
    return { content: [{ type: 'text', text: JSON.stringify(result) }] }
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'Tool failed' }] }
  }
})
server.connect(new StdioServerTransport()).catch(error => { console.error(error); process.exitCode = 1 })
