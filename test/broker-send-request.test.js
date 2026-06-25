/**
 * Area 4 — sendRequest
 *
 * Covers: rejection when not connected, JSON message format, UUID v4 format,
 * distinct IDs for concurrent requests, and default params = {}.
 */

import { vi, describe, it, expect, beforeAll, afterEach } from 'vitest'

//----------------------------------------------------------------------------//
//                              ws mock                                        //
//----------------------------------------------------------------------------//

const { fakeWSS } = vi.hoisted(() => ({
  fakeWSS: {
    _cb: null,
    on (evt, fn) { if (evt === 'connection') this._cb = fn },
    simulateConnection (sock, req) { this._cb?.(sock, req) },
  }
}))

vi.mock('ws', () => ({ WebSocketServer: vi.fn(() => fakeWSS) }))

//----------------------------------------------------------------------------//
//                           module under test                                 //
//----------------------------------------------------------------------------//

import { startBroker, sendRequest } from '../src/Broker.js'

//----------------------------------------------------------------------------//
//                              FakeSocket                                     //
//----------------------------------------------------------------------------//

class FakeSocket {
  static OPEN = 1
  readyState   = 1
  sent         = []
  _h           = {}
  _once        = {}

  send (d)    { this.sent.push(JSON.parse(d)) }
  close (code){ this.readyState = 3 }
  on (e, fn)  { this._h[e] = fn }
  once (e, fn){ this._once[e] = fn }

  triggerMsg (raw) {
    const fn = this._once.message
    if (fn) { delete this._once.message; fn(raw); return }
    this._h.message?.(raw)
  }
  triggerClose () { this.readyState = 3; this._h.close?.() }
}

//----------------------------------------------------------------------------//
//                               test setup                                    //
//----------------------------------------------------------------------------//

const TOKEN = 'tok-req'
const UUID4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

beforeAll(() => startBroker(3001, TOKEN))

let _sock = null
afterEach(() => { _sock?.triggerClose(); _sock = null })

function connect () {
  const s = new FakeSocket()
  fakeWSS.simulateConnection(s, { url: '/bc' })
  s.triggerMsg(JSON.stringify({ type: 'hello', accessToken: TOKEN }))
  _sock = s
  return s
}

function settle (idx = -1) {
  // Resolve a pending request at the given sent[] index so tests can clean up
  const msg = _sock.sent.at(idx)
  _sock.triggerMsg(JSON.stringify({ id: msg.id, result: null }))
}

//----------------------------------------------------------------------------//
//                       area 4 — sendRequest                                 //
//----------------------------------------------------------------------------//

describe('4 — sendRequest', () => {
  it('4-1: rejects immediately when not connected', async () => {
    // No connect() call — initial state
    await expect(sendRequest('deck_get')).rejects.toThrow('no BrowserCard instance connected')
  })

  it('4-2: sends JSON with id, method, params when connected', async () => {
    connect()
    const p = sendRequest('card_get', { card_id: 'bc-card-1' })
    const msg = _sock.sent.at(-1)
    expect(msg).toMatchObject({ method: 'card_get', params: { card_id: 'bc-card-1' } })
    expect(typeof msg.id).toBe('string')
    settle()
    await p
  })

  it('4-3: id is a valid UUID v4', async () => {
    connect()
    const p = sendRequest('list_cards')
    expect(_sock.sent.at(-1).id).toMatch(UUID4_RE)
    settle()
    await p
  })

  it('4-4: two concurrent requests have distinct ids', async () => {
    connect()
    const p1 = sendRequest('deck_get')
    const p2 = sendRequest('list_cards')
    const id1 = _sock.sent.at(-2).id
    const id2 = _sock.sent.at(-1).id
    expect(id1).not.toBe(id2)
    // Clean up both pending requests
    _sock.triggerMsg(JSON.stringify({ id: id1, result: null }))
    _sock.triggerMsg(JSON.stringify({ id: id2, result: null }))
    await Promise.all([p1, p2])
  })

  it('4-5: omitting params sends params: {} by default', async () => {
    connect()
    const p = sendRequest('deck_get')   // no second argument
    expect(_sock.sent.at(-1).params).toEqual({})
    settle()
    await p
  })
})
