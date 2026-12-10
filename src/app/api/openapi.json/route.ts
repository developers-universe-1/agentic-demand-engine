import { NextResponse } from 'next/server'
import { toolDefinitions } from '@/lib/tools'
export function GET() {
  return NextResponse.json({
    openapi: '3.1.0', info: { title: 'Community Demand Engine', version: '1.1.0', license: { name: 'MIT' }, description: 'Free self-hosted software. Optional provider usage is billed by providers. Demo data is synthetic.' },
    servers: [{ url: '/' }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    paths: { '/api/tools': {
      get: { operationId: 'listTools', summary: 'Discover tools and schemas', responses: { '200': { description: 'Tool definitions' } } },
      post: { operationId: 'callTool', summary: 'Invoke a tool', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { oneOf: toolDefinitions.map(tool => ({ type: 'object', required: ['name', 'arguments'], additionalProperties: false, properties: { name: { const: tool.name }, arguments: tool.inputSchema } })) } } } }, responses: { '200': { description: 'Tool result' }, '400': { description: 'Invalid input or provider error' }, '401': { description: 'Unauthorized' }, '413': { description: 'Body too large' }, '503': { description: 'HTTP invocation not configured' } } },
    } },
  })
}
