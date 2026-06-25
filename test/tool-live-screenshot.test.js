/**
 * Area 9 — live_screenshot image handling
 *
 * live_screenshot is the only tool with special result handling:
 * - If BC returns a "data:image/png;base64,<base64>" data-URI string,
 *   the tool returns { content:[{ type:'image', data:'<base64>', mimeType:'image/png' }] }.
 * - Otherwise it falls through to ToolResult (text content).
 */

import { vi, describe, it, expect, beforeAll, beforeEach } from 'vitest'

//----------------------------------------------------------------------------//
//                         mocks (hoisted)                                     //
//----------------------------------------------------------------------------//

const { tools, mockSendRequest } = vi.hoisted(() => ({
  tools:           new Map(),
  mockSendRequest: vi.fn(),
}))

vi.mock('../src/Broker.js', () => ({
  startBroker: vi.fn(),
  isConnected: vi.fn(() => true),
  getStatus:   vi.fn(() => ({ connected: true })),
  sendRequest: mockSendRequest,
}))

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: class {
    server = { getClientVersion: () => undefined }
    tool (name, _desc, schema, handler) { tools.set(name, { schema, handler }) }
    connect = vi.fn(() => Promise.resolve())
  }
}))

vi.mock('@modelcontextprotocol/sdk/server/stdio.js', () => ({
  StdioServerTransport: class {}
}))

//----------------------------------------------------------------------------//
//                               setup                                         //
//----------------------------------------------------------------------------//

beforeAll(async () => {
  process.env.BC_ACCESS_TOKEN = 'test-tok'
  const { createServer } = await import('../src/createServer.js')
  createServer()
})

beforeEach(() => {
  mockSendRequest.mockReset()
})

const PREFIX  = 'data:image/png;base64,'
const B64DATA = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

async function screenshot () {
  return tools.get('live_screenshot').handler({})
}

//----------------------------------------------------------------------------//
//                  area 9 — live_screenshot                                   //
//----------------------------------------------------------------------------//

describe('9 — live_screenshot image handling', () => {
  it('9-1: data-URI response → image content with stripped base64', async () => {
    mockSendRequest.mockResolvedValue(PREFIX + B64DATA)
    const result = await screenshot()
    expect(result.content).toHaveLength(1)
    expect(result.content[0]).toEqual({ type: 'image', data: B64DATA, mimeType: 'image/png' })
  })

  it('9-4: data field does NOT contain the data-URI prefix', async () => {
    mockSendRequest.mockResolvedValue(PREFIX + B64DATA)
    const result = await screenshot()
    expect(result.content[0].data).not.toContain('data:image')
    expect(result.content[0].data).not.toContain('base64,')
  })

  it('9-2: plain string (no data-URI) falls through to text ToolResult', async () => {
    mockSendRequest.mockResolvedValue('some plain string')
    const result = await screenshot()
    expect(result.content[0].type).toBe('text')
    expect(result.content[0].text).toBe('some plain string')
  })

  it('9-3: non-string result falls through to text ToolResult', async () => {
    mockSendRequest.mockResolvedValue(null)
    const result = await screenshot()
    expect(result.content[0].type).toBe('text')
    expect(result.content[0].text).toBe('null')
  })

  it('9-3b: object result falls through to JSON text', async () => {
    mockSendRequest.mockResolvedValue({ error: 'capture failed' })
    const result = await screenshot()
    expect(result.content[0].type).toBe('text')
    expect(JSON.parse(result.content[0].text)).toEqual({ error: 'capture failed' })
  })
})
