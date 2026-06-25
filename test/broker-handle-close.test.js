/**
 * Area 3 — handleClose
 *
 * Covers: state reset on disconnect, pending request rejection,
 * and silent handling of a close with no pending requests.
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

import { startBroker, isConnected, getStatus, sendRequest } from '../src/Broker.js'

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

const TOKEN = 'tok-close'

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

//----------------------------------------------------------------------------//
//                         area 3 — handleClose                                //
//----------------------------------------------------------------------------//

describe('3 — handleClose', () => {
  it('3-1: isConnected() returns false after disconnect', () => {
    connect()
    expect(isConnected()).toBe(true)
    _sock.triggerClose(); _sock = null
    expect(isConnected()).toBe(false)
  })

  it('3-2: getStatus() reports disconnected and clears all fields', () => {
    connect()
    _sock.triggerClose(); _sock = null
    const s = getStatus()
    expect(s.connected).toBe(false)
    expect(s.deck_name).toBeUndefined()
    expect(s.current_card).toBeUndefined()
    expect(s.connected_at).toBeUndefined()
  })

  it('3-3: outstanding requests are rejected with "BrowserCard disconnected"', async () => {
    connect()
    const p1 = sendRequest('deck_get')
    const p2 = sendRequest('list_cards')
    _sock.triggerClose(); _sock = null
    await expect(p1).rejects.toThrow('BrowserCard disconnected')
    await expect(p2).rejects.toThrow('BrowserCard disconnected')
  })

  it('3-4: close with no pending requests: no exception', () => {
    connect()
    expect(() => { _sock.triggerClose(); _sock = null }).not.toThrow()
  })
})
