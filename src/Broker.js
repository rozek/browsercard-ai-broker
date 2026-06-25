/*******************************************************************************
*                                                                              *
*                    BrowserCard-AI-Broker — WebSocket Broker                  *
*                                                                              *
*******************************************************************************/

  import { WebSocketServer } from 'ws'
  import { randomUUID }      from 'node:crypto'

//----------------------------------------------------------------------------//
//                                Configuration                               //
//----------------------------------------------------------------------------//

  const RequestTimeout = 30_000           // ms before a pending request expires

//----------------------------------------------------------------------------//
//                               internal State                               //
//----------------------------------------------------------------------------//

  let _Socket       = null            // the single active BrowserCard WebSocket
  let _DeckName     = null              // deck name reported at connection time
  let _currentCard  = null                   // name of the card currently shown
  let _connectedAt  = null           // ISO timestamp of the accepted connection

  const _pendingRequests = new Map()   // request UUID → { resolve,reject,Timer }

//----------------------------------------------------------------------------//
//                              private Helpers                               //
//----------------------------------------------------------------------------//

/**** handleMessage — dispatches incoming data from BrowserCard ****/

  function handleMessage (rawData) {
    let Msg
    try { Msg = JSON.parse(rawData) } catch (Signal) { return }

    if (Msg.type === 'notify') {
      if (Msg.event === 'card_changed') { _currentCard = Msg.cardName }
      return
    }

    const Entry = _pendingRequests.get(Msg.id)
    if (Entry == null) { return }

    clearTimeout(Entry.Timer)
    _pendingRequests.delete(Msg.id)

    if (Msg.error != null) {
      Entry.reject(new Error(Msg.error))
    } else {
      Entry.resolve(Msg.result)
    }
  }

/**** handleClose — resets all state and rejects outstanding requests ****/

  function handleClose () {
    _Socket      = null
    _DeckName    = null
    _currentCard = null
    _connectedAt = null

    for (const [, Entry] of _pendingRequests) {
      clearTimeout(Entry.Timer)
      Entry.reject(new Error('BrowserCard disconnected'))
    }
    _pendingRequests.clear()
  }

//----------------------------------------------------------------------------//
//                              public Interface                              //
//----------------------------------------------------------------------------//

/**** startBroker — opens the WebSocket server and waits for a BC connection ****/

  export function startBroker (Port, AccessToken) {
    const WSS = new WebSocketServer({ port:Port })
      WSS.on('connection', (Socket, Request) => {
        if (Request.url !== '/bc') { Socket.close(4004, 'wrong path'); return }

        Socket.once('message', (Data) => {
          let Hello
          try { Hello = JSON.parse(Data) } catch (Signal) {
            Socket.close(4000, 'invalid JSON')
            return
          }

          if ((Hello.type !== 'hello') || (Hello.accessToken !== AccessToken)) {
            Socket.send(JSON.stringify({ type:'error', reason:'invalid_token' }))
            Socket.close(4001, 'invalid token')
            return
          }

          if (_Socket != null) {
            Socket.send(JSON.stringify({ type:'error', reason:'already_connected' }))
            Socket.close(4002, 'already connected')
            return
          }

          _Socket      = Socket
          _DeckName    = Hello.deckName    ?? null
          _currentCard = Hello.currentCard ?? null
          _connectedAt = new Date().toISOString()

          Socket.send(JSON.stringify({ type:'welcome' }))
          Socket.on('message', handleMessage)
          Socket.on('close', handleClose)
        })
      })
      WSS.on('error', (Signal) => {
        if (Signal.code === 'EADDRINUSE') {
          console.error(
            `FATAL: WebSocket port ${Port} is already in use — ` +
            `another BrowserCard-AI-Broker instance is already running. Exiting.`
          )
          process.exit(1)
        }
        console.error('WebSocket server error:', Signal.message)
      })

    console.error(`BrowserCard-AI-Broker: WebSocket listening on ws://localhost:${Port}/bc`)
  }

/**** isConnected — returns true when a BrowserCard instance is connected and ready ****/

  export function isConnected () {
    return (_Socket != null) && (_Socket.readyState === 1) // 1 = WebSocket.OPEN
  }

/**** getStatus — returns a snapshot of the current connection state ****/

  export function getStatus () {
    return {
      connected:    isConnected(),
      deck_name:    _DeckName    ?? undefined,
      current_card: _currentCard ?? undefined,
      connected_at: _connectedAt ?? undefined,
    }
  }

/**** sendRequest — sends a JSON-RPC-style request to BC and returns a promise ****/

  export function sendRequest (Method, Params = {}) {
    if (! isConnected()) {
      return Promise.reject(new Error('no BrowserCard instance connected'))
    }

    const Resolvers = Promise.withResolvers()

    const ID    = randomUUID()
    const Timer = setTimeout(() => {
      _pendingRequests.delete(ID)
      Resolvers.reject(new Error(`request timeout: ${Method}`))
    }, RequestTimeout)

    _pendingRequests.set(ID, {
      resolve: Resolvers.resolve,
      reject:  Resolvers.reject,
      Timer,
    })
    _Socket.send(JSON.stringify({ id:ID, method:Method, params:Params }))

    return Resolvers.promise
  }
