/**
 * Area 5 — index.js helpers: asText, ToolResult, proxy
 *
 * These are internal to index.js. We test them indirectly by invoking
 * the registered tool handlers and observing their return values.
 *
 *   asText:     tested via ToolResult wrapping
 *   ToolResult: the common shape every non-screenshot tool returns
 *   proxy:      the bridge from tool handler → sendRequest
 */

import { vi, describe, it, expect, beforeAll, beforeEach } from 'vitest'

//----------------------------------------------------------------------------//
//                         mocks (hoisted)                                     //
//----------------------------------------------------------------------------//

const { tools, mockSendRequest, mockGetStatus } = vi.hoisted(() => ({
  tools:           new Map(),
  mockSendRequest: vi.fn(),
  mockGetStatus:   vi.fn(),
}))

vi.mock('../src/Broker.js', () => ({
  startBroker: vi.fn(),
  isConnected: vi.fn(() => true),
  getStatus:   mockGetStatus,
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
  mockGetStatus.mockReset()
})

//----------------------------------------------------------------------------//
//                    5a/5b — asText / ToolResult                             //
//----------------------------------------------------------------------------//

describe('5a/5b — asText and ToolResult wrapping', () => {
  it('string result is preserved as-is in text content', async () => {
    mockSendRequest.mockResolvedValue('hello world')
    const result = await tools.get('deck_get').handler({})
    expect(result.content[0].type).toBe('text')
    expect(result.content[0].text).toBe('hello world')
  })

  it('object result is JSON-stringified with 2-space indent', async () => {
    const obj = { name: 'Deck', CardWidth: 600 }
    mockSendRequest.mockResolvedValue(obj)
    const result = await tools.get('deck_get').handler({})
    expect(result.content[0].text).toBe(JSON.stringify(obj, null, 2))
  })

  it('null result → "null" string', async () => {
    mockSendRequest.mockResolvedValue(null)
    const result = await tools.get('deck_get').handler({})
    expect(result.content[0].text).toBe('null')
  })

  it('undefined result → "null" string', async () => {
    mockSendRequest.mockResolvedValue(undefined)
    const result = await tools.get('deck_get').handler({})
    expect(result.content[0].text).toBe('null')
  })

  it('number result → stringified number', async () => {
    mockSendRequest.mockResolvedValue(42)
    const result = await tools.get('deck_get').handler({})
    expect(result.content[0].text).toBe('42')
  })

  it('result is always wrapped in a single-element content array', async () => {
    mockSendRequest.mockResolvedValue('x')
    const result = await tools.get('deck_get').handler({})
    expect(result.content).toHaveLength(1)
    expect(result.content[0]).toMatchObject({ type: 'text' })
  })
})

//----------------------------------------------------------------------------//
//                         5c — proxy forwarding                              //
//----------------------------------------------------------------------------//

describe('5c — proxy', () => {
  it('proxy forwards method and params to sendRequest', async () => {
    mockSendRequest.mockResolvedValue('ok')
    await tools.get('deck_patch').handler({ props: { Name: 'New Name' } })
    expect(mockSendRequest).toHaveBeenCalledWith('deck_patch', { props: { Name: 'New Name' } })
  })

  it('proxy rejects when sendRequest rejects', async () => {
    mockSendRequest.mockRejectedValue(new Error('BC error'))
    await expect(
      tools.get('deck_get').handler({})
    ).rejects.toThrow('BC error')
  })

  it('resolved value is wrapped in ToolResult', async () => {
    mockSendRequest.mockResolvedValue({ cards: [] })
    const result = await tools.get('list_cards').handler({})
    expect(result).toMatchObject({
      content: [{ type: 'text', text: JSON.stringify({ cards: [] }, null, 2) }]
    })
  })
})
