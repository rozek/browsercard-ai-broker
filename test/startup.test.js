/**
 * Area 10 — startup: BC_ACCESS_TOKEN guard, WS port and MCP port defaults
 *
 * index.js calls process.exit(1) if BC_ACCESS_TOKEN is not set, starts the
 * WebSocket broker on BC_BROKER_PORT (default 3457), and serves MCP over
 * Streamable HTTP on BC_MCP_PORT (default 3456).
 *
 * We exercise both the exit path and the normal startup path by importing
 * index.js dynamically after setting env vars. vi.resetModules() is used
 * before each dynamic import so that index.js re-executes its top-level code.
 */

import { vi, describe, it, expect, beforeEach } from 'vitest'

//----------------------------------------------------------------------------//
//                              mocks                                          //
//----------------------------------------------------------------------------//

const { mockStartBroker, App, mockListen, mockHTTPServer } = vi.hoisted(() => {
  const mockHTTPServer = { on: vi.fn() }
  const mockListen     = vi.fn(() => mockHTTPServer)
  const App = {
    use:    vi.fn(),
    post:   vi.fn(),
    get:    vi.fn(),
    delete: vi.fn(),
    listen: mockListen,
  }
  return { mockStartBroker: vi.fn(), App, mockListen, mockHTTPServer }
})

vi.mock('../src/Broker.js', () => ({
  startBroker: mockStartBroker,
  isConnected: vi.fn(() => false),
  getStatus:   vi.fn(),
  sendRequest: vi.fn(),
}))

vi.mock('../src/createServer.js', () => ({
  createServer: vi.fn(() => ({ connect: vi.fn(() => Promise.resolve()) })),
}))

vi.mock('@modelcontextprotocol/sdk/server/streamableHttp.js', () => ({
  StreamableHTTPServerTransport: class {},
}))

vi.mock('@modelcontextprotocol/sdk/types.js', () => ({
  isInitializeRequest: vi.fn(() => false),
}))

vi.mock('express', () => {
  const express = vi.fn(() => App)
  express.json = vi.fn(() => (_req, _res, next) => next?.())
  return { default: express }
})

//----------------------------------------------------------------------------//
//                               setup                                         //
//----------------------------------------------------------------------------//

beforeEach(() => {
  mockStartBroker.mockReset()
  mockListen.mockClear()
  mockHTTPServer.on.mockClear()
  App.get.mockClear()
  delete process.env.BC_ACCESS_TOKEN
  delete process.env.BC_BROKER_PORT
  delete process.env.BC_MCP_PORT
})

//----------------------------------------------------------------------------//
//                       area 10 — startup guard                               //
//----------------------------------------------------------------------------//

describe('10 — startup: BC_ACCESS_TOKEN guard', () => {
  it('10-1: missing token calls process.exit(1)', async () => {
    vi.resetModules()
    const exitSpy = vi.spyOn(process, 'exit').mockImplementationOnce(() => {
      throw new Error('process.exit(1)')
    })
    try {
      await import('../src/index.js')
    } catch (e) {
      expect(e.message).toBe('process.exit(1)')
    }
    expect(exitSpy).toHaveBeenCalledWith(1)
    exitSpy.mockRestore()
  })

  it('10-2: valid token: startBroker called, no exit', async () => {
    vi.resetModules()
    process.env.BC_ACCESS_TOKEN = 'my-token'
    const exitSpy = vi.spyOn(process, 'exit')
    await import('../src/index.js')
    expect(exitSpy).not.toHaveBeenCalled()
    expect(mockStartBroker).toHaveBeenCalledWith(expect.any(Number), 'my-token')
    exitSpy.mockRestore()
  })

  it('10-3: BC_BROKER_PORT not set → startBroker called with default 3457', async () => {
    vi.resetModules()
    process.env.BC_ACCESS_TOKEN = 'tok'
    await import('../src/index.js')
    expect(mockStartBroker).toHaveBeenCalledWith(3457, 'tok')
  })

  it('10-4: BC_BROKER_PORT = "4000" → startBroker called with port 4000', async () => {
    vi.resetModules()
    process.env.BC_ACCESS_TOKEN = 'tok'
    process.env.BC_BROKER_PORT  = '4000'
    await import('../src/index.js')
    expect(mockStartBroker).toHaveBeenCalledWith(4000, 'tok')
  })

  it('10-5: BC_MCP_PORT not set → HTTP server listens on default 3456', async () => {
    vi.resetModules()
    process.env.BC_ACCESS_TOKEN = 'tok'
    await import('../src/index.js')
    expect(mockListen).toHaveBeenCalledWith(3456, expect.any(String), expect.any(Function))
  })

  it('10-6: BC_MCP_PORT = "8080" → HTTP server listens on port 8080', async () => {
    vi.resetModules()
    process.env.BC_ACCESS_TOKEN = 'tok'
    process.env.BC_MCP_PORT     = '8080'
    await import('../src/index.js')
    expect(mockListen).toHaveBeenCalledWith(8080, expect.any(String), expect.any(Function))
  })

  it('10-7: a GET /health route is registered', async () => {
    vi.resetModules()
    process.env.BC_ACCESS_TOKEN = 'tok'
    await import('../src/index.js')
    const Paths = App.get.mock.calls.map((Call) => Call[0])
    expect(Paths).toContain('/health')
  })
})
