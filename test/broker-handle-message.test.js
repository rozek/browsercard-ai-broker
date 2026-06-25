/**
 * Area 2 — handleMessage dispatch
 *
 * Covers: response routing (resolve/reject), unknown id, malformed JSON,
 * notify/card_changed handling, and request timeout.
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

const TOKEN = 'tok-msg'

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

function reply (id, result) {
  _sock.triggerMsg(JSON.stringify({ id, result }))
}

function replyError (id, error) {
  _sock.triggerMsg(JSON.stringify({ id, error }))
}

//----------------------------------------------------------------------------//
//                   2a — response routing                                     //
//----------------------------------------------------------------------------//

describe('2a — response routing', () => {
  it('matching id + result: sendRequest promise resolves', async () => {
    connect()
    const p   = sendRequest('deck_get')
    const msg = _sock.sent.at(-1)
    reply(msg.id, { name: 'Deck' })
    await expect(p).resolves.toEqual({ name: 'Deck' })
  })

  it('matching id + error: sendRequest promise rejects', async () => {
    connect()
    const p   = sendRequest('card_get', { card_id: 'x' })
    const msg = _sock.sent.at(-1)
    replyError(msg.id, 'not found')
    await expect(p).rejects.toThrow('not found')
  })

  it('unknown id: silently ignored, no exception', () => {
    connect()
    expect(() => {
      _sock.triggerMsg(JSON.stringify({ id: 'unknown-uuid', result: 42 }))
    }).not.toThrow()
  })

  it('malformed JSON: silently ignored, no exception', () => {
    connect()
    expect(() => {
      _sock.triggerMsg('{ not json !!!')
    }).not.toThrow()
    expect(isConnected()).toBe(true)
  })
})

//----------------------------------------------------------------------------//
//                      2b — notify handling                                   //
//----------------------------------------------------------------------------//

describe('2b — notify handling', () => {
  it('card_changed notify updates getStatus().current_card', () => {
    connect()
    _sock.triggerMsg(JSON.stringify({
      type: 'notify', event: 'card_changed', cardName: 'Chapter 2'
    }))
    expect(getStatus().current_card).toBe('Chapter 2')
  })

  it('notify with unknown event: ignored, no exception', () => {
    connect()
    expect(() => {
      _sock.triggerMsg(JSON.stringify({ type: 'notify', event: 'something_else' }))
    }).not.toThrow()
  })
})

//----------------------------------------------------------------------------//
//                    2c — timeout cleanup                                     //
//----------------------------------------------------------------------------//

describe('2c — timeout cleanup', () => {
  it('request pending for 30 s rejects with timeout message', async () => {
    vi.useFakeTimers()
    try {
      connect()
      const p = sendRequest('live_eval', { expression: '1+1' })
      vi.advanceTimersByTime(30_000)
      await expect(p).rejects.toThrow('request timeout: live_eval')
    } finally {
      vi.useRealTimers()
    }
  })

  it('response before timeout: timer cleared, no double-settle', async () => {
    vi.useFakeTimers()
    try {
      connect()
      const p   = sendRequest('deck_get')
      const msg = _sock.sent.at(-1)
      reply(msg.id, { ok: true })
      vi.advanceTimersByTime(30_000)   // should be a no-op now
      await expect(p).resolves.toEqual({ ok: true })
    } finally {
      vi.useRealTimers()
    }
  })
})
