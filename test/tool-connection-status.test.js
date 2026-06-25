/**
 * Area 6 — connection_status tool
 *
 * This tool is answered server-side using getStatus() and must NOT call
 * sendRequest() (it works even when BrowserCard is not connected).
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
  isConnected: vi.fn(() => false),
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
//                  area 6 — connection_status                                 //
//----------------------------------------------------------------------------//

describe('6 — connection_status tool', () => {
  it('6-1: returns status object even when BC is not connected', async () => {
    mockGetStatus.mockReturnValue({ connected: false })
    const result = await tools.get('connection_status').handler({})
    expect(result.content[0].type).toBe('text')
    const parsed = JSON.parse(result.content[0].text)
    expect(parsed.connected).toBe(false)
  })

  it('6-2: returns connected status with deck/card/time when BC is connected', async () => {
    mockGetStatus.mockReturnValue({
      connected:    true,
      deck_name:    'Demo Deck',
      current_card: 'Intro',
      connected_at: '2026-06-16T10:00:00.000Z',
    })
    const result = await tools.get('connection_status').handler({})
    const parsed = JSON.parse(result.content[0].text)
    expect(parsed.connected).toBe(true)
    expect(parsed.deck_name).toBe('Demo Deck')
    expect(parsed.current_card).toBe('Intro')
    expect(typeof parsed.connected_at).toBe('string')
  })

  it('6-3: does NOT call sendRequest — answered server-side only', async () => {
    mockGetStatus.mockReturnValue({ connected: false })
    await tools.get('connection_status').handler({})
    expect(mockSendRequest).not.toHaveBeenCalled()
  })
})
