# BrowserCard-AI-Broker — Test Plan

**Status:** 106 automated tests · 106 passing

---

## Overview

The broker consists of three modules under `src/`:

| File | Responsibility |
|------|---------------|
| `src/Broker.js`       | WebSocket server — connection lifecycle, auth, request routing |
| `src/createServer.js` | MCP server factory — 29 tools in 9 groups, Zod input schemas, `proxy()` helper, per-tool logging wrapper |
| `src/index.js`        | HTTP entry point — Express + MCP-over-Streamable-HTTP transport, `/health` endpoint, startup guards |

A build step bundles all three into a single distributable: `npm run build` (esbuild) emits `dist/BrowserCard-AI-Broker.js` with the npm dependencies kept external.

Testing strategy: pure unit tests with fake WebSocket / mocked MCP infrastructure. No real network, no real MCP transport, no real BrowserCard. Tests import the sources directly from `src/`, not the bundle.

---

## Test Tooling

```
npm install --save-dev vitest
```

`package.json` scripts:
```json
"scripts": {
  "build": "esbuild src/index.js --bundle --platform=node --format=esm --packages=external --outfile=dist/BrowserCard-AI-Broker.js",
  "start": "node dist/BrowserCard-AI-Broker.js",
  "test":  "vitest run"
}
```

All test files live in `test/`. The package uses `"type":"module"`; Vitest runs the ESM sources directly under Node 22.

---

## Fakes & Fixtures

### FakeWebSocket / FakeWebSocketServer

A minimal `ws` replacement that captures sent messages and allows tests to drive `message` / `close` events:

```js
class FakeSocket {
  static OPEN = 1
  readyState = 0
  sent = []

  send (data) { this.sent.push(JSON.parse(data)) }
  close (code, reason) { this.readyState = 3; this._onclose?.(code, reason) }

  triggerOpen ()               { this.readyState = 1 }
  triggerMessage (obj)         { this._onmessage?.(JSON.stringify(obj)) }
  triggerClose (code, reason)  { this._onclose?.(code, reason) }

  on (evt, fn) {
    if (evt === 'message') this._onmessage = fn
    if (evt === 'close')   this._onclose   = fn
  }
  once (evt, fn) { if (evt === 'message') this._oncemessage = fn }
}
```

### resetBrokerState

Because `Broker.js` uses module-level singletons (`_Socket`, `_pendingRequests`, …), each test must start from a clean state. Reset by calling `handleClose()` (exported for tests) or by re-importing the module (using `vi.resetModules()`).

### Mock `McpServer`

The tool tests (areas 5–9) mock `@modelcontextprotocol/sdk/server/mcp.js`, capturing each registered tool's schema and handler in a `Map`. Because `createServer.js` wraps every handler in a logging shim that reads `Server.server.getClientVersion?.()`, the mock must expose a `server` stub:

```js
McpServer: class {
  server = { getClientVersion: () => undefined }
  tool (name, _desc, schema, handler) { tools.set(name, { schema, handler }) }
  connect = vi.fn(() => Promise.resolve())
}
```

---

## Area 1 — Broker: WebSocket connection handshake

File: `test/broker-connection.test.js`

### 1a — path guard

| # | Description | Expected |
|---|-------------|----------|
| 1a-1 | Connection on wrong path (e.g. `/`) | Socket closed with code 4004 |
| 1a-2 | Connection on `/bc` with valid token | Socket accepted, `welcome` sent |

### 1b — token authentication

| # | Description | Expected |
|---|-------------|----------|
| 1b-1 | `hello` message with correct token | `welcome` sent; `isConnected()` returns `true` |
| 1b-2 | `hello` with wrong token | `error` message sent; socket closed with code 4001 |
| 1b-3 | `hello` with missing `type` field | Treated as wrong token → code 4001 |
| 1b-4 | Malformed JSON as first message | Socket closed with code 4000 |

### 1c — single-connection enforcement

| # | Description | Expected |
|---|-------------|----------|
| 1c-1 | Second `hello` while already connected | `already_connected` error + code 4002 on new socket; first socket unaffected |
| 1c-2 | After first BC disconnects, a new `hello` is accepted | `welcome` sent; `isConnected()` returns `true` |

### 1d — `hello` metadata fields

| # | Description | Expected |
|---|-------------|----------|
| 1d-1 | `hello` includes `deckName` and `currentCard` | `getStatus()` returns those values |
| 1d-2 | `hello` omits optional fields | `getStatus()` returns `undefined` for missing fields |

---

## Area 2 — Broker: `handleMessage`

File: `test/broker-handle-message.test.js`

### 2a — response routing

| # | Description | Expected |
|---|-------------|----------|
| 2a-1 | Response with matching `id`, `result` field | Corresponding `sendRequest` promise resolves with `result` |
| 2a-2 | Response with matching `id`, `error` field | Corresponding promise rejects with `Error(msg.error)` |
| 2a-3 | Response with unknown `id` | Silently ignored; no exception |
| 2a-4 | Malformed JSON | Silently ignored; no exception |

### 2b — `notify` handling

| # | Description | Expected |
|---|-------------|----------|
| 2b-1 | `{ type:'notify', event:'card_changed', cardName:'Foo' }` | `getStatus().current_card` becomes `'Foo'` |
| 2b-2 | Notify with unknown event | Ignored; no exception |

### 2c — timeout cleanup

| # | Description | Expected |
|---|-------------|----------|
| 2c-1 | Request pending for 30 s (fake timers) | Promise rejects with `"request timeout: <method>"` |
| 2c-2 | Response arrives before timeout | Timer is cleared; no double-settle |

---

## Area 3 — Broker: `handleClose`

File: `test/broker-handle-close.test.js`

| # | Description | Expected |
|---|-------------|----------|
| 3-1 | Disconnect after successful connection | `isConnected()` returns `false` |
| 3-2 | `getStatus()` after disconnect | All fields `undefined`; `connected` is `false` |
| 3-3 | Outstanding requests at disconnect time | All promises reject with `"BrowserCard disconnected"` |
| 3-4 | No pending requests at disconnect | No exception |

---

## Area 4 — Broker: `sendRequest`

File: `test/broker-send-request.test.js`

| # | Description | Expected |
|---|-------------|----------|
| 4-1 | Called when not connected | Immediately rejects with `"no BrowserCard instance connected"` |
| 4-2 | Called when connected | Sends JSON with `id` (UUID), `method`, `params` |
| 4-3 | `id` field is a valid UUID v4 | Matches `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i` |
| 4-4 | Two concurrent requests | Each has a distinct `id`; both resolve independently |
| 4-5 | Default `params` is `{}` when omitted | Sent JSON contains `"params":{}` |

---

## Area 5 — createServer.js helpers

File: `test/index-helpers.test.js`

These helpers are module-internal to `createServer.js`; test them by importing the module and driving tool handlers directly (mock `sendRequest`).

### 5a — `asText`

| # | Input | Expected output |
|---|-------|----------------|
| 5a-1 | `'hello'` (string) | `'hello'` (unchanged) |
| 5a-2 | `{ a:1 }` | `'{\n  "a": 1\n}'` |
| 5a-3 | `null` | `'null'` |
| 5a-4 | `undefined` | `'null'` |
| 5a-5 | `42` | `'42'` |

### 5b — `ToolResult`

| # | Description | Expected |
|---|-------------|----------|
| 5b-1 | Wraps string value | `{ content:[{ type:'text', text:'hello' }] }` |
| 5b-2 | Wraps object value | `text` field is `JSON.stringify(obj, null, 2)` |

### 5c — `proxy`

| # | Description | Expected |
|---|-------------|----------|
| 5c-1 | `sendRequest` resolves with object | Returns `ToolResult(object)` |
| 5c-2 | `sendRequest` rejects | `proxy()` also rejects with same error |
| 5c-3 | `params` is forwarded verbatim | `sendRequest` called with matching method + params |

---

## Area 6 — MCP tool: `connection_status`

File: `test/tool-connection-status.test.js`

| # | Description | Expected |
|---|-------------|----------|
| 6-1 | No BC connected | Returns JSON with `connected:false`; no error |
| 6-2 | BC connected | Returns JSON with `connected:true`, `deck_name`, `current_card`, `connected_at` |
| 6-3 | Does NOT call `sendRequest` | Tool is answered entirely server-side |

---

## Area 7 — Zod input schemas

File: `test/input-schemas.test.js`

These schemas are module-internal; test them by driving registered tool handlers with invalid inputs and asserting Zod throws / the MCP layer returns a validation error.

### 7a — `DeckPropsSchema`

| # | Case | Expected |
|---|------|----------|
| 7a-1 | All optional fields omitted | Valid |
| 7a-2 | `CardWidth` as string `"600"` | Zod error (must be number) |
| 7a-3 | Unknown extra key | Passes (Zod strips by default) |

### 7b — `CardPropsSchema`

| # | Case | Expected |
|---|------|----------|
| 7b-1 | `Alpha` = 0.5 | Valid |
| 7b-2 | `Alpha` = 1.1 | Zod error (max 1) |
| 7b-3 | `Alpha` = -0.1 | Zod error (min 0) |
| 7b-4 | `Color` = `null` | Valid (nullable) |

### 7c — `WidgetPropsSchema`

| # | Case | Expected |
|---|------|----------|
| 7c-1 | `TextAlign` = `'left'` | Valid |
| 7c-2 | `TextAlign` = `'justify'` | Zod error |
| 7c-3 | `FontWeight` = `'bold'` | Valid |
| 7c-4 | `FontWeight` = `'heavy'` | Zod error |
| 7c-5 | `Curvature` = 1.0 | Valid |
| 7c-6 | `Curvature` = 1.1 | Zod error (max 1) |

### 7d — `RectSchema`

| # | Case | Expected |
|---|------|----------|
| 7d-1 | All four fields present and positive | Valid |
| 7d-2 | `width` = 0 | Zod error (must be positive) |
| 7d-3 | Missing `x` field | Zod error (required) |

### 7e — `AnchorsSchema`

| # | Case | Expected |
|---|------|----------|
| 7e-1 | `['left-width','top-height']` | Valid |
| 7e-2 | `['left-right','height-bottom']` | Valid |
| 7e-3 | `['invalid','top-height']` | Zod error |
| 7e-4 | Single-element array | Zod error (tuple requires 2) |

### 7f — `FindQuerySchema`

| # | Case | Expected |
|---|------|----------|
| 7f-1 | Empty object | Valid |
| 7f-2 | `scope:'all'` | Valid |
| 7f-3 | `scope:'decks'` | Zod error |
| 7f-4 | `widgetType:'button'` | Valid |
| 7f-5 | `widgetType:'image'` | Zod error |

### 7g — `card_add.parent_id` (nested cards)

| # | Case | Expected |
|---|------|----------|
| 7g-1 | `'bc-card-2'` (string) | Valid |
| 7g-2 | `null` (deck root) | Valid |
| 7g-3 | omitted (`undefined`) | Valid (optional) |
| 7g-4 | a number | Zod error |

### 7h — `card_move` params

| # | Case | Expected |
|---|------|----------|
| 7h-1 | `card_id` string / `undefined` | Valid / Zod error (required) |
| 7h-2 | `parent_id` string / null / omitted | all Valid |
| 7h-3 | `index` `0` / `-1` / omitted | Valid / Zod error / Valid |

---

## Area 8 — MCP tools: forwarding to BC

File: `test/tool-forwarding.test.js`

For each tool, verify that:
1. The correct `method` string is passed to `sendRequest`.
2. The correct `params` object (constructed from tool inputs) is forwarded.
3. The tool result wraps the resolved value in `ToolResult`.

| Tool | Method forwarded | Key params |
|------|-----------------|------------|
| `deck_get` | `deck_get` | (none) |
| `deck_patch` | `deck_patch` | `{ props }` |
| `deck_save` | `deck_save` | (none) |
| `list_cards` | `list_cards` | (none) |
| `list_widgets` | `list_widgets` | `{ card_id }` |
| `find` | `find` | `{ query }` |
| `card_get` | `card_get` | `{ card_id }` |
| `card_patch` | `card_patch` | `{ card_id, props }` |
| `card_add` | `card_add` | `{ props, parent_id?, index? }` |
| `card_delete` | `card_delete` | `{ card_id }` (cascade: deletes the subtree) |
| `card_reorder` | `card_reorder` | `{ card_id, new_index }` (relative to siblings) |
| `card_move` | `card_move` | `{ card_id, parent_id?, index? }` (re-parent + subtree) |
| `widget_get` | `widget_get` | `{ card_id, widget_id }` |
| `widget_patch` | `widget_patch` | `{ card_id, widget_id, props }` |
| `widget_add` | `widget_add` | `{ card_id, type, props?, rect?, index? }` |
| `widget_delete` | `widget_delete` | `{ card_id, widget_id }` |
| `widget_transfer` | `widget_transfer` | `{ src_card_id, widget_id, dst_card_id }` |
| `widget_reorder` | `widget_reorder` | `{ card_id, widget_id, new_index }` |
| `widget_get_rect` | `widget_get_rect` | `{ card_id, widget_id }` |
| `widget_set_rect` | `widget_set_rect` | `{ card_id, widget_id, rect, anchors? }` |
| `script_get` | `script_get` | `{ target }` |
| `script_set` | `script_set` | `{ target, script }` |
| `extras_get` | `extras_get` | `{ target }` |
| `extras_set` | `extras_set` | `{ target, key, value }` |
| `extras_delete` | `extras_delete` | `{ target, key }` |
| `live_eval` | `live_eval` | `{ expression }` |
| `live_send` | `live_send` | `{ target, message, args? }` |
| `live_navigate` | `live_navigate` | `{ card }` |

---

## Area 9 — `live_screenshot` image handling

File: `test/tool-live-screenshot.test.js`

| # | Description | Expected |
|---|-------------|----------|
| 9-1 | `sendRequest` returns `data:image/png;base64,<base64>` | Returns `{ content:[{ type:'image', data:'<base64>', mimeType:'image/png' }] }` |
| 9-2 | `sendRequest` returns a plain string (no data-URI prefix) | Falls through to `ToolResult` — returns text content |
| 9-3 | `sendRequest` returns a non-string (e.g. `null`) | Falls through to `ToolResult` — returns `"null"` |
| 9-4 | Base64 data stripped correctly | `data` does not contain the `data:image/png;base64,` prefix |

---

## Area 10 — Startup: token guard, ports, and HTTP wiring

File: `test/startup.test.js`

`index.js` calls `process.exit(1)` when `BC_ACCESS_TOKEN` is unset, starts the WebSocket broker on `BC_BROKER_PORT` (default `3457`), and serves MCP over Streamable HTTP on `BC_MCP_PORT` (default `3456`). Express, the Streamable-HTTP transport, and `createServer` are mocked.

| # | Description | Expected |
|---|-------------|----------|
| 10-1 | `BC_ACCESS_TOKEN` not set (empty string) | `process.exit(1)` called before `startBroker` |
| 10-2 | `BC_ACCESS_TOKEN` set to non-empty value | `startBroker` called with the token; process does not exit |
| 10-3 | `BC_BROKER_PORT` not set | `startBroker` called with default port `3457` |
| 10-4 | `BC_BROKER_PORT` set to `"4000"` | `startBroker` called with port `4000` |
| 10-5 | `BC_MCP_PORT` not set | HTTP server listens on default port `3456` |
| 10-6 | `BC_MCP_PORT` set to `"8080"` | HTTP server listens on port `8080` |
| 10-7 | HTTP routes registered | a `GET /health` route is registered |

---

## Not automatically testable

The following require a real running system and are covered by manual testing only:

- **Full round-trip** — real BrowserCard instance connects and tools return live data
- **Streamable-HTTP MCP transport** — real `StreamableHTTPServerTransport` session handshake (`POST/GET/DELETE /mcp`) and actual LLM tool calls via the MCP protocol
- **Timeout under real load** — 30-second request timeout with a non-responsive BC
- **Concurrent LLM sessions** — multiple MCP clients, each with its own session/transport, sharing the same broker singleton

---

## File Layout

```
BrowserCard-AI-Broker/
  src/
    Broker.js
    createServer.js
    index.js
  dist/
    BrowserCard-AI-Broker.js         ← bundled output (npm run build)
  package.json
  test/
    broker-connection.test.js        ← areas 1a–1d
    broker-handle-message.test.js    ← area 2
    broker-handle-close.test.js      ← area 3
    broker-send-request.test.js      ← area 4
    index-helpers.test.js            ← area 5
    tool-connection-status.test.js   ← area 6
    input-schemas.test.js            ← area 7
    tool-forwarding.test.js          ← area 8
    tool-live-screenshot.test.js     ← area 9
    startup.test.js                  ← area 10
```
