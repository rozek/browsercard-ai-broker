/**
 * Area 8 — MCP tool forwarding
 *
 * For each of the 28 proxy-based tools (all except connection_status and
 * live_screenshot), verify that:
 *   1. The correct method string is forwarded to sendRequest.
 *   2. The correct params object is forwarded.
 *   3. The resolved value is wrapped in a ToolResult text-content response.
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
  mockSendRequest.mockResolvedValue('ok')
})

async function invoke (toolName, args = {}) {
  return tools.get(toolName).handler(args)
}

function expectProxy (method, params) {
  expect(mockSendRequest).toHaveBeenCalledWith(method, params)
}

//----------------------------------------------------------------------------//
//                     area 8 — forwarding                                     //
//----------------------------------------------------------------------------//

describe('8 — tool forwarding to sendRequest', () => {
  // Group 2 — deck
  it('deck_get: forwards deck_get with no params', async () => {
    await invoke('deck_get')
    expectProxy('deck_get', {})
  })

  it('deck_patch: forwards deck_patch with props', async () => {
    await invoke('deck_patch', { props: { Name: 'X' } })
    expectProxy('deck_patch', { props: { Name: 'X' } })
  })

  it('deck_save: forwards deck_save with no params', async () => {
    await invoke('deck_save')
    expectProxy('deck_save', {})
  })

  // Group 3 — navigation
  it('list_cards: forwards list_cards with no params', async () => {
    await invoke('list_cards')
    expectProxy('list_cards', {})
  })

  it('list_widgets: forwards list_widgets with card_id', async () => {
    await invoke('list_widgets', { card_id: 'bc-card-1' })
    expectProxy('list_widgets', { card_id: 'bc-card-1' })
  })

  it('find: forwards find with query', async () => {
    await invoke('find', { query: { scope: 'widgets' } })
    expectProxy('find', { query: { scope: 'widgets' } })
  })

  // Group 4 — cards
  it('card_get: forwards card_get with card_id', async () => {
    await invoke('card_get', { card_id: 'bc-card-1' })
    expectProxy('card_get', { card_id: 'bc-card-1' })
  })

  it('card_patch: forwards card_patch with card_id and props', async () => {
    await invoke('card_patch', { card_id: 'bc-card-1', props: { Name: 'Y' } })
    expectProxy('card_patch', { card_id: 'bc-card-1', props: { Name: 'Y' } })
  })

  it('card_add: forwards card_add with props and optional index', async () => {
    await invoke('card_add', { props: { Name: 'New' }, index: 2 })
    expectProxy('card_add', { props: { Name: 'New' }, index: 2 })
  })

  it('card_delete: forwards card_delete with card_id', async () => {
    await invoke('card_delete', { card_id: 'bc-card-1' })
    expectProxy('card_delete', { card_id: 'bc-card-1' })
  })

  it('card_add: forwards parent_id when given (nested insertion)', async () => {
    await invoke('card_add', { props: { Name: 'Child' }, parent_id: 'bc-card-2', index: 0 })
    expectProxy('card_add', { props: { Name: 'Child' }, parent_id: 'bc-card-2', index: 0 })
  })

  it('card_reorder: forwards card_reorder with card_id and new_index', async () => {
    await invoke('card_reorder', { card_id: 'bc-card-1', new_index: 3 })
    expectProxy('card_reorder', { card_id: 'bc-card-1', new_index: 3 })
  })

  it('card_move: forwards card_id, parent_id and index', async () => {
    await invoke('card_move', { card_id: 'bc-card-4', parent_id: 'bc-card-2', index: 1 })
    expectProxy('card_move', { card_id: 'bc-card-4', parent_id: 'bc-card-2', index: 1 })
  })

  it('card_move: forwards parent_id null (move to deck root)', async () => {
    await invoke('card_move', { card_id: 'bc-card-3', parent_id: null })
    expectProxy('card_move', { card_id: 'bc-card-3', parent_id: null, index: undefined })
  })

  // Group 5 — widgets
  it('widget_get: forwards widget_get with card_id and widget_id', async () => {
    await invoke('widget_get', { card_id: 'c', widget_id: 'w' })
    expectProxy('widget_get', { card_id: 'c', widget_id: 'w' })
  })

  it('widget_patch: forwards widget_patch with card_id, widget_id, props', async () => {
    await invoke('widget_patch', { card_id: 'c', widget_id: 'w', props: { Value: 'Hi' } })
    expectProxy('widget_patch', { card_id: 'c', widget_id: 'w', props: { Value: 'Hi' } })
  })

  it('widget_add: forwards widget_add with card_id, type, optional props/rect/index', async () => {
    await invoke('widget_add', { card_id: 'c', type: 'button', props: { Name: 'B' } })
    expectProxy('widget_add', { card_id: 'c', type: 'button', props: { Name: 'B' }, rect: undefined, index: undefined })
  })

  it('widget_add: forwards index when provided', async () => {
    await invoke('widget_add', { card_id: 'c', type: 'field', index: 2 })
    expectProxy('widget_add', { card_id: 'c', type: 'field', props: undefined, rect: undefined, index: 2 })
  })

  it('widget_delete: forwards widget_delete with card_id and widget_id', async () => {
    await invoke('widget_delete', { card_id: 'c', widget_id: 'w' })
    expectProxy('widget_delete', { card_id: 'c', widget_id: 'w' })
  })

  it('widget_transfer: forwards widget_transfer with src, widget, dst', async () => {
    await invoke('widget_transfer', { src_card_id: 'c1', widget_id: 'w', dst_card_id: 'c2' })
    expectProxy('widget_transfer', { src_card_id: 'c1', widget_id: 'w', dst_card_id: 'c2' })
  })

  it('widget_reorder: forwards widget_reorder with card_id, widget_id and new_index', async () => {
    await invoke('widget_reorder', { card_id: 'c', widget_id: 'w', new_index: 0 })
    expectProxy('widget_reorder', { card_id: 'c', widget_id: 'w', new_index: 0 })
  })

  // Group 6 — geometry
  it('widget_get_rect: forwards widget_get_rect with card_id and widget_id', async () => {
    await invoke('widget_get_rect', { card_id: 'c', widget_id: 'w' })
    expectProxy('widget_get_rect', { card_id: 'c', widget_id: 'w' })
  })

  it('widget_set_rect: forwards widget_set_rect with rect and optional anchors', async () => {
    const rect = { x: 10, y: 20, width: 100, height: 50 }
    await invoke('widget_set_rect', { card_id: 'c', widget_id: 'w', rect })
    expectProxy('widget_set_rect', { card_id: 'c', widget_id: 'w', rect, anchors: undefined })
  })

  // Group 7 — scripting
  it('script_get: forwards script_get with target', async () => {
    await invoke('script_get', { target: 'bc-card-1' })
    expectProxy('script_get', { target: 'bc-card-1' })
  })

  it('script_set: forwards script_set with target and script', async () => {
    await invoke('script_set', { target: 'bc-card-1', script: 'on("click",()=>{})' })
    expectProxy('script_set', { target: 'bc-card-1', script: 'on("click",()=>{})' })
  })

  // Group 8 — extras
  it('extras_get: forwards extras_get with target', async () => {
    await invoke('extras_get', { target: 'bc-card-1' })
    expectProxy('extras_get', { target: 'bc-card-1' })
  })

  it('extras_set: forwards extras_set with target, key, value', async () => {
    await invoke('extras_set', { target: 'bc-card-1', key: 'score', value: 42 })
    expectProxy('extras_set', { target: 'bc-card-1', key: 'score', value: 42 })
  })

  it('extras_delete: forwards extras_delete with target and key', async () => {
    await invoke('extras_delete', { target: 'bc-card-1', key: 'score' })
    expectProxy('extras_delete', { target: 'bc-card-1', key: 'score' })
  })

  // Group 9 — live interaction (except live_screenshot)
  it('live_eval: forwards live_eval with expression', async () => {
    await invoke('live_eval', { expression: '1 + 1' })
    expectProxy('live_eval', { expression: '1 + 1' })
  })

  it('live_send: forwards live_send with target, message, optional args', async () => {
    await invoke('live_send', { target: 'bc-card-1', message: 'click', args: [1, 2] })
    expectProxy('live_send', { target: 'bc-card-1', message: 'click', args: [1, 2] })
  })

  it('live_navigate: forwards live_navigate with card (string)', async () => {
    await invoke('live_navigate', { card: 'Intro' })
    expectProxy('live_navigate', { card: 'Intro' })
  })

  it('live_navigate: forwards live_navigate with card (number)', async () => {
    await invoke('live_navigate', { card: 0 })
    expectProxy('live_navigate', { card: 0 })
  })

  it('result is wrapped in ToolResult (text content)', async () => {
    mockSendRequest.mockResolvedValue({ id: 'bc-card-2' })
    const result = await invoke('card_add', { props: {} })
    expect(result).toMatchObject({
      content: [{ type: 'text', text: JSON.stringify({ id: 'bc-card-2' }, null, 2) }]
    })
  })
})
