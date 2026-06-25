/**
 * Areas 1a–1d — WebSocket connection handshake
 *
 * Covers: path guard, token authentication, single-connection enforcement,
 * and metadata extraction from the hello message.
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

import { startBroker, isConnected, getStatus } from '../src/Broker.js'

//----------------------------------------------------------------------------//
//                              FakeSocket                                     //
//----------------------------------------------------------------------------//

class FakeSocket {
  static OPEN = 1
  readyState   = 1
  sent         = []
  closeCode    = null
  _h           = {}
  _once        = {}

  send (d)    { this.sent.push(JSON.parse(d)) }
  close (code){ this.readyState = 3; this.closeCode = code }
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

const TOKEN = 'secret-tok'

beforeAll(() => startBroker(3001, TOKEN))

let _sock = null
afterEach(() => { _sock?.triggerClose(); _sock = null })

function connect (opts = {}) {
  const s     = new FakeSocket()
  const hello = { type: 'hello', accessToken: opts.token ?? TOKEN }
  if (opts.deckName    !== undefined) hello.deckName    = opts.deckName
  if (opts.currentCard !== undefined) hello.currentCard = opts.currentCard
  fakeWSS.simulateConnection(s, { url: opts.url ?? '/bc' })
  s.triggerMsg(JSON.stringify(hello))
  _sock = s
  return s
}

//----------------------------------------------------------------------------//
//                       1a — path guard                                       //
//----------------------------------------------------------------------------//

describe('1a — path guard', () => {
  it('wrong path: socket closed with code 4004', () => {
    const s = new FakeSocket()
    fakeWSS.simulateConnection(s, { url: '/notbc' })
    expect(s.readyState).toBe(3)
    expect(s.closeCode).toBe(4004)
    expect(isConnected()).toBe(false)
  })

  it('correct path /bc: welcome sent, isConnected() true', () => {
    connect()
    expect(isConnected()).toBe(true)
    expect(_sock.sent).toContainEqual({ type: 'welcome' })
  })
})

//----------------------------------------------------------------------------//
//                    1b — token authentication                                //
//----------------------------------------------------------------------------//

describe('1b — token authentication', () => {
  it('correct token: welcome sent, isConnected() true', () => {
    connect()
    expect(isConnected()).toBe(true)
    expect(_sock.sent).toContainEqual({ type: 'welcome' })
  })

  it('wrong token: error sent, socket closed with 4001', () => {
    const s = new FakeSocket()
    fakeWSS.simulateConnection(s, { url: '/bc' })
    s.triggerMsg(JSON.stringify({ type: 'hello', accessToken: 'WRONG' }))
    expect(s.closeCode).toBe(4001)
    expect(s.sent).toContainEqual({ type: 'error', reason: 'invalid_token' })
    expect(isConnected()).toBe(false)
  })

  it('hello with missing type treated as wrong token', () => {
    const s = new FakeSocket()
    fakeWSS.simulateConnection(s, { url: '/bc' })
    s.triggerMsg(JSON.stringify({ accessToken: TOKEN }))  // no type
    expect(s.closeCode).toBe(4001)
    expect(isConnected()).toBe(false)
  })

  it('malformed JSON: socket closed with 4000', () => {
    const s = new FakeSocket()
    fakeWSS.simulateConnection(s, { url: '/bc' })
    s.triggerMsg('{ not valid json !!!')
    expect(s.closeCode).toBe(4000)
    expect(isConnected()).toBe(false)
  })
})

//----------------------------------------------------------------------------//
//               1c — single-connection enforcement                            //
//----------------------------------------------------------------------------//

describe('1c — single-connection enforcement', () => {
  it('second hello rejected with already_connected, first unaffected', () => {
    connect()
    expect(isConnected()).toBe(true)

    const s2 = new FakeSocket()
    fakeWSS.simulateConnection(s2, { url: '/bc' })
    s2.triggerMsg(JSON.stringify({ type: 'hello', accessToken: TOKEN }))

    expect(s2.closeCode).toBe(4002)
    expect(s2.sent).toContainEqual({ type: 'error', reason: 'already_connected' })
    expect(isConnected()).toBe(true)   // first socket still alive
  })

  it('new connection accepted after first disconnects', () => {
    connect()
    _sock.triggerClose(); _sock = null
    expect(isConnected()).toBe(false)

    connect()
    expect(isConnected()).toBe(true)
  })
})

//----------------------------------------------------------------------------//
//                    1d — hello metadata fields                               //
//----------------------------------------------------------------------------//

describe('1d — hello metadata fields', () => {
  it('deckName and currentCard stored in getStatus()', () => {
    connect({ deckName: 'My Deck', currentCard: 'Intro' })
    const s = getStatus()
    expect(s.deck_name).toBe('My Deck')
    expect(s.current_card).toBe('Intro')
    expect(s.connected).toBe(true)
    expect(typeof s.connected_at).toBe('string')
  })

  it('missing optional fields → undefined in getStatus()', () => {
    connect()   // no deckName / currentCard
    const s = getStatus()
    expect(s.deck_name).toBeUndefined()
    expect(s.current_card).toBeUndefined()
  })
})
