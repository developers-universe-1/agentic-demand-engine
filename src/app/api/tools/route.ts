import { NextRequest, NextResponse } from 'next/server'
import { executeTool, toolDefinitions } from '@/lib/tools'
import { z } from 'zod'
export const dynamic = 'force-dynamic'
export function GET() { return NextResponse.json({ tools: toolDefinitions }) }
export async function POST(request: NextRequest) {
  const token = process.env.DEMAND_API_TOKEN
  if (!token) return NextResponse.json({ error: 'Configure DEMAND_API_TOKEN to enable HTTP tool calls' }, { status: 503 })
  if (request.headers.get('authorization') !== `Bearer ${token}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await request.text()
    if (Buffer.byteLength(body) > 1_000_000) return NextResponse.json({ error: 'Body exceeds 1 MB' }, { status: 413 })
    const { name, arguments: args } = z.object({ name: z.string(), arguments: z.unknown().optional() }).strict().parse(JSON.parse(body))
    return NextResponse.json({ result: await executeTool(name, args ?? {}) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Tool failed' }, { status: 400 })
  }
}
