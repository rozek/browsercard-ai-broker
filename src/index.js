/*******************************************************************************
*                                                                              *
*                            BrowserCard-AI-Broker                             *
*                                                                              *
*******************************************************************************/

  import express                           from 'express'
  import { randomUUID }                    from 'node:crypto'
  import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
  import { isInitializeRequest }           from '@modelcontextprotocol/sdk/types.js'
  import { startBroker, getStatus }        from './Broker.js'
  import { createServer }                  from './createServer.js'

//----------------------------------------------------------------------------//
//                                Configuration                               //
//----------------------------------------------------------------------------//

  const BrokerPort  = parseInt(process.env.BC_BROKER_PORT ?? '3457', 10)
  const MCPPort     = parseInt(process.env.BC_MCP_PORT    ?? '3456', 10)
  const MCPHost     = process.env.BC_MCP_HOST ?? '127.0.0.1'
  const AccessToken = process.env.BC_ACCESS_TOKEN ?? ''

  if (AccessToken === '') {
    console.error('BC_ACCESS_TOKEN environment variable is required')
    process.exit(1)
  }

//----------------------------------------------------------------------------//
//                       WebSocket link to BrowserCard                        //
//----------------------------------------------------------------------------//

  startBroker(BrokerPort, AccessToken)

//----------------------------------------------------------------------------//
//                          MCP over Streamable HTTP                          //
//----------------------------------------------------------------------------//

  const Transports = Object.create(null) // sessionId → StreamableHTTPServerTransport

  const App = express()
    App.use(express.json())

/**** POST /mcp — client→server messages (incl. the initial handshake) ****/

  App.post('/mcp', async (Request, Response) => {
    const SessionId = Request.headers['mcp-session-id']

    let Transport
    switch (true) {
      case ((SessionId != null) && (Transports[SessionId] != null)):
        Transport = Transports[SessionId]
        break

      case ((SessionId == null) && isInitializeRequest(Request.body)): {
        Transport = new StreamableHTTPServerTransport({
          sessionIdGenerator:   () => randomUUID(),
          onsessioninitialized: (Id) => { Transports[Id] = Transport },
        })
        Transport.onclose = () => {
          if (Transport.sessionId != null) { delete Transports[Transport.sessionId] }
        }

        const Server = createServer(() => Transport.sessionId) // fresh MCP server per session,
        await Server.connect(Transport)                        // all sharing the same Broker singleton
        break
      }

      default:
        Response.status(400).json({
          jsonrpc: '2.0',
          error:   { code:-32000, message:'Bad Request: no valid session ID provided' },
          id:      null,
        })
        return
    }

    await Transport.handleRequest(Request, Response, Request.body)
  })

/**** handleSessionRequest — shared logic for GET (SSE) and DELETE (teardown) ****/

  async function handleSessionRequest (Request, Response) {
    const SessionId = Request.headers['mcp-session-id']
    if ((SessionId == null) || (Transports[SessionId] == null)) {
      Response.status(400).send('Invalid or missing session ID')
      return
    }
    await Transports[SessionId].handleRequest(Request, Response)
  }

  App.get   ('/mcp', handleSessionRequest)  // server→client notifications (SSE)
  App.delete('/mcp', handleSessionRequest)       // explicit session termination

/**** GET /health — broker status without an MCP client; 200 if BC connected ****/

  App.get('/health', (_Request, Response) => {
    const Status = getStatus()
    Response.status(Status.connected ? 200 : 503).json(Status)
  })

//----------------------------------------------------------------------------//
//                                  Startup                                   //
//----------------------------------------------------------------------------//

  const HTTPServer = App.listen(MCPPort, MCPHost, () => {
    console.error(
      `BrowserCard-AI-Broker: MCP (Streamable HTTP) listening on http://${MCPHost}:${MCPPort}/mcp`
    )
  })

  HTTPServer.on('error', (Signal) => {
    if (Signal.code === 'EADDRINUSE') {
      console.error(
        `FATAL: MCP port ${MCPPort} is already in use — ` +
        `another BrowserCard-AI-Broker instance might already be running. Exiting.`
      )
    } else {
      console.error('FATAL: HTTP server error:', Signal.message)
    }
    process.exit(1)
  })
