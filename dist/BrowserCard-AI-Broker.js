// src/index.js
import express from "express";
import { randomUUID as randomUUID2 } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";

// src/Broker.js
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
var RequestTimeout = 3e4;
var _Socket = null;
var _DeckName = null;
var _currentCard = null;
var _connectedAt = null;
var _pendingRequests = /* @__PURE__ */ new Map();
function handleMessage(rawData) {
  let Msg;
  try {
    Msg = JSON.parse(rawData);
  } catch (Signal) {
    return;
  }
  if (Msg.type === "notify") {
    if (Msg.event === "card_changed") {
      _currentCard = Msg.cardName;
    }
    return;
  }
  const Entry = _pendingRequests.get(Msg.id);
  if (Entry == null) {
    return;
  }
  clearTimeout(Entry.Timer);
  _pendingRequests.delete(Msg.id);
  if (Msg.error != null) {
    Entry.reject(new Error(Msg.error));
  } else {
    Entry.resolve(Msg.result);
  }
}
function handleClose() {
  _Socket = null;
  _DeckName = null;
  _currentCard = null;
  _connectedAt = null;
  for (const [, Entry] of _pendingRequests) {
    clearTimeout(Entry.Timer);
    Entry.reject(new Error("BrowserCard disconnected"));
  }
  _pendingRequests.clear();
}
function startBroker(Port, AccessToken2) {
  const WSS = new WebSocketServer({ port: Port });
  WSS.on("connection", (Socket, Request) => {
    if (Request.url !== "/bc") {
      Socket.close(4004, "wrong path");
      return;
    }
    Socket.once("message", (Data) => {
      let Hello;
      try {
        Hello = JSON.parse(Data);
      } catch (Signal) {
        Socket.close(4e3, "invalid JSON");
        return;
      }
      if (Hello.type !== "hello" || Hello.accessToken !== AccessToken2) {
        Socket.send(JSON.stringify({ type: "error", reason: "invalid_token" }));
        Socket.close(4001, "invalid token");
        return;
      }
      if (_Socket != null) {
        Socket.send(JSON.stringify({ type: "error", reason: "already_connected" }));
        Socket.close(4002, "already connected");
        return;
      }
      _Socket = Socket;
      _DeckName = Hello.deckName ?? null;
      _currentCard = Hello.currentCard ?? null;
      _connectedAt = (/* @__PURE__ */ new Date()).toISOString();
      Socket.send(JSON.stringify({ type: "welcome" }));
      Socket.on("message", handleMessage);
      Socket.on("close", handleClose);
    });
  });
  WSS.on("error", (Signal) => {
    if (Signal.code === "EADDRINUSE") {
      console.error(
        `FATAL: WebSocket port ${Port} is already in use \u2014 another BrowserCard-AI-Broker instance is already running. Exiting.`
      );
      process.exit(1);
    }
    console.error("WebSocket server error:", Signal.message);
  });
  console.error(`BrowserCard-AI-Broker: WebSocket listening on ws://localhost:${Port}/bc`);
}
function isConnected() {
  return _Socket != null && _Socket.readyState === 1;
}
function getStatus() {
  return {
    connected: isConnected(),
    deck_name: _DeckName ?? void 0,
    current_card: _currentCard ?? void 0,
    connected_at: _connectedAt ?? void 0
  };
}
function sendRequest(Method, Params = {}) {
  if (!isConnected()) {
    return Promise.reject(new Error("no BrowserCard instance connected"));
  }
  const Resolvers = Promise.withResolvers();
  const ID = randomUUID();
  const Timer = setTimeout(() => {
    _pendingRequests.delete(ID);
    Resolvers.reject(new Error(`request timeout: ${Method}`));
  }, RequestTimeout);
  _pendingRequests.set(ID, {
    resolve: Resolvers.resolve,
    reject: Resolvers.reject,
    Timer
  });
  _Socket.send(JSON.stringify({ id: ID, method: Method, params: Params }));
  return Resolvers.promise;
}

// src/createServer.js
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
function asText(Value) {
  return typeof Value === "string" ? Value : JSON.stringify(Value ?? null, null, 2);
}
function ToolResult(Value) {
  return { content: [{ type: "text", text: asText(Value) }] };
}
async function proxy(Method, Params = {}) {
  const Result = await sendRequest(Method, Params);
  return ToolResult(Result);
}
var DeckPropsSchema = z.object({
  Name: z.string().optional(),
  readOnly: z.boolean().optional(),
  swipeToAdjacentCard: z.boolean().optional(),
  Script: z.string().optional(),
  CardWidth: z.number().optional(),
  CardHeight: z.number().optional(),
  SnapToGrid: z.boolean().optional(),
  GridWidth: z.number().optional(),
  GridHeight: z.number().optional()
});
var CardPropsSchema = z.object({
  Name: z.string().optional(),
  Color: z.string().nullable().optional(),
  Alpha: z.number().min(0).max(1).optional(),
  dontSearch: z.boolean().optional(),
  Script: z.string().optional()
});
var WidgetPropsSchema = z.object({
  Name: z.string().optional(),
  visible: z.boolean().optional(),
  Script: z.string().optional(),
  Value: z.string().optional(),
  showName: z.boolean().optional(),
  autoHilite: z.boolean().optional(),
  enabled: z.boolean().optional(),
  sharedHilite: z.boolean().optional(),
  Hilite: z.boolean().optional(),
  IconId: z.string().nullable().optional(),
  lockText: z.boolean().optional(),
  scrolling: z.boolean().optional(),
  showLines: z.boolean().optional(),
  dontSearch: z.boolean().optional(),
  sharedText: z.boolean().optional(),
  TextAlign: z.enum(["left", "center", "right"]).optional(),
  FontSize: z.number().optional(),
  FontWeight: z.enum(["normal", "bold"]).optional(),
  Color: z.string().optional(),
  FillColor: z.string().optional(),
  BorderColor: z.string().optional(),
  BorderWidth: z.number().optional(),
  ArrowStart: z.boolean().optional(),
  ArrowEnd: z.boolean().optional(),
  Curvature: z.number().min(-1).max(1).optional(),
  Sides: z.number().int().optional(),
  CornerRadius: z.number().optional(),
  ImageData: z.string().optional(),
  actualWidth: z.number().optional(),
  actualHeight: z.number().optional(),
  Configuration: z.record(z.unknown()).optional()
});
var RectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive()
});
var AnchorsSchema = z.tuple([
  z.enum(["left-width", "left-right", "width-right"]),
  z.enum(["top-height", "top-bottom", "height-bottom"])
]);
var FindQuerySchema = z.object({
  scope: z.enum(["cards", "widgets", "all"]).optional(),
  namePattern: z.string().optional(),
  widgetType: z.enum(["button", "field", "shape", "picture", "generic"]).optional(),
  valueContains: z.string().optional(),
  scriptContains: z.string().optional()
});
function createServer(getSessionId = () => void 0) {
  const Server = new McpServer({ name: "BrowserCard-AI-Broker", version: "1.0.0" });
  const registerTool = Server.tool.bind(Server);
  Server.tool = (Name, ...Rest) => {
    const Handler = Rest.pop();
    const loggedHandler = (...Args) => {
      const Client = Server.server.getClientVersion?.();
      const Session = getSessionId() ?? "?";
      const Origin = Client?.name == null ? `session=${Session}` : `${Client.name}@${Client.version ?? "?"} session=${Session}`;
      console.error(`[tool] ${(/* @__PURE__ */ new Date()).toISOString()} ${Origin} \u2192 ${Name}`);
      return Handler(...Args);
    };
    return registerTool(Name, ...Rest, loggedHandler);
  };
  Server.tool(
    "connection_status",
    "Returns the current connection status. This is the only tool that works without a connected BrowserCard instance.",
    {},
    async () => ToolResult(getStatus())
  );
  Server.tool(
    "deck_get",
    "Returns the metadata properties of the currently loaded deck (name, dimensions, grid settings, script, etc.).",
    {},
    async () => proxy("deck_get")
  );
  Server.tool(
    "deck_patch",
    "Updates one or more metadata properties of the currently loaded deck.",
    { props: DeckPropsSchema },
    async ({ props }) => proxy("deck_patch", { props })
  );
  Server.tool(
    "deck_save",
    "Instructs BrowserCard to persist the current deck state to its internal storage (IndexedDB).",
    {},
    async () => proxy("deck_save")
  );
  Server.tool(
    "list_cards",
    "Lists all cards in the deck with their id, name, widget count, and whether a script is present.",
    {},
    async () => proxy("list_cards")
  );
  Server.tool(
    "list_widgets",
    "Lists all widgets on a card with id, name, type, visibility, and pixel position.",
    { card_id: z.string().describe("ID of the card to inspect") },
    async ({ card_id }) => proxy("list_widgets", { card_id })
  );
  Server.tool(
    "find",
    "Searches the deck for cards or widgets matching one or more criteria.",
    { query: FindQuerySchema },
    async ({ query }) => proxy("find", { query })
  );
  Server.tool(
    "card_get",
    "Returns the properties of a card, excluding its widgets.",
    { card_id: z.string() },
    async ({ card_id }) => proxy("card_get", { card_id })
  );
  Server.tool(
    "card_patch",
    "Updates one or more properties of a card.",
    { card_id: z.string(), props: CardPropsSchema },
    async ({ card_id, props }) => proxy("card_patch", { card_id, props })
  );
  Server.tool(
    "card_add",
    "Adds a new card to the deck and returns its generated id. Appends at the end when no index is given.",
    { props: CardPropsSchema, index: z.number().int().optional() },
    async ({ props, index }) => proxy("card_add", { props, index })
  );
  Server.tool(
    "card_delete",
    "Deletes a card and all its widgets from the deck.",
    { card_id: z.string() },
    async ({ card_id }) => proxy("card_delete", { card_id })
  );
  Server.tool(
    "card_reorder",
    "Moves a card to a new position (0-based) within the deck.",
    { card_id: z.string(), new_index: z.number().int().min(0) },
    async ({ card_id, new_index }) => proxy("card_reorder", { card_id, new_index })
  );
  Server.tool(
    "widget_get",
    "Returns all properties of a widget, including type-specific fields.",
    { card_id: z.string(), widget_id: z.string() },
    async ({ card_id, widget_id }) => proxy("widget_get", { card_id, widget_id })
  );
  Server.tool(
    "widget_patch",
    "Updates one or more properties of a widget. The widget type is immutable.",
    { card_id: z.string(), widget_id: z.string(), props: WidgetPropsSchema },
    async ({ card_id, widget_id, props }) => proxy("widget_patch", { card_id, widget_id, props })
  );
  Server.tool(
    "widget_add",
    "Adds a new widget to a card and returns its generated id. Without a rect, the widget is centred on the card.",
    {
      card_id: z.string(),
      type: z.enum(["button", "field", "shape", "picture", "generic"]),
      props: WidgetPropsSchema.optional(),
      rect: RectSchema.optional(),
      index: z.number().int().optional()
    },
    async ({ card_id, type, props, rect, index }) => proxy("widget_add", { card_id, type, props, rect, index })
  );
  Server.tool(
    "widget_delete",
    "Deletes a widget from a card.",
    { card_id: z.string(), widget_id: z.string() },
    async ({ card_id, widget_id }) => proxy("widget_delete", { card_id, widget_id })
  );
  Server.tool(
    "widget_transfer",
    "Moves a widget from one card to another, preserving all its properties.",
    {
      src_card_id: z.string(),
      widget_id: z.string(),
      dst_card_id: z.string()
    },
    async ({ src_card_id, widget_id, dst_card_id }) => proxy("widget_transfer", { src_card_id, widget_id, dst_card_id })
  );
  Server.tool(
    "widget_reorder",
    "Moves a widget to a new stacking position (0-based) within its card. 0 = backmost, Widgets.length-1 = frontmost. Out-of-range values are clamped.",
    { card_id: z.string(), widget_id: z.string(), new_index: z.number().int().min(0) },
    async ({ card_id, widget_id, new_index }) => proxy("widget_reorder", { card_id, widget_id, new_index })
  );
  Server.tool(
    "widget_get_rect",
    "Returns the position and size of a widget as {x, y, width, height} in pixels, abstracting the internal Anchors/Offsets representation.",
    { card_id: z.string(), widget_id: z.string() },
    async ({ card_id, widget_id }) => proxy("widget_get_rect", { card_id, widget_id })
  );
  Server.tool(
    "widget_set_rect",
    "Sets the position and size of a widget in pixels. Translates to BrowserCard's Anchors/Offsets internally.",
    {
      card_id: z.string(),
      widget_id: z.string(),
      rect: RectSchema,
      anchors: AnchorsSchema.optional().describe('defaults to ["left-width", "top-height"] when omitted')
    },
    async ({ card_id, widget_id, rect, anchors }) => proxy("widget_set_rect", { card_id, widget_id, rect, anchors })
  );
  Server.tool(
    "script_get",
    'Returns the script of an element. target: "deck" | card_id | "card_id/widget_id".',
    { target: z.string() },
    async ({ target }) => proxy("script_get", { target })
  );
  Server.tool(
    "script_set",
    'Replaces the script of an element. target: "deck" | card_id | "card_id/widget_id".',
    { target: z.string(), script: z.string() },
    async ({ target, script }) => proxy("script_set", { target, script })
  );
  Server.tool(
    "extras_get",
    'Returns all non-schema properties of an element \u2014 custom state written by scripts via the "me" proxy and persisted alongside the standard fields in the deck JSON.',
    { target: z.string() },
    async ({ target }) => proxy("extras_get", { target })
  );
  Server.tool(
    "extras_set",
    "Writes a custom property on an element. Rejects reserved schema key names.",
    { target: z.string(), key: z.string(), value: z.any() },
    async ({ target, key, value }) => proxy("extras_set", { target, key, value })
  );
  Server.tool(
    "extras_delete",
    "Deletes a custom property from an element.",
    { target: z.string(), key: z.string() },
    async ({ target, key }) => proxy("extras_delete", { target, key })
  );
  Server.tool(
    "live_eval",
    "Evaluates a JavaScript expression in the BrowserCard scripting context and returns the result. Has access to the full BC API: go, Widget, send, me, my, etc.",
    { expression: z.string() },
    async ({ expression }) => proxy("live_eval", { expression })
  );
  Server.tool(
    "live_send",
    'Sends a BrowserCard message to an element. target: "deck" | card_id | "card_id/widget_id".',
    {
      target: z.string(),
      message: z.string(),
      args: z.array(z.any()).optional()
    },
    async ({ target, message, args }) => proxy("live_send", { target, message, args })
  );
  Server.tool(
    "live_navigate",
    "Navigates to a card by name, id, or 0-based index.",
    { card: z.union([z.string(), z.number()]) },
    async ({ card }) => proxy("live_navigate", { card })
  );
  Server.tool(
    "live_screenshot",
    "Captures the current rendered state of the connected BrowserCard as a PNG image.",
    {},
    async () => {
      const Result = await sendRequest("live_screenshot");
      const Prefix = "data:image/png;base64,";
      if (typeof Result === "string" && Result.startsWith(Prefix)) {
        const Data = Result.slice(Prefix.length);
        return { content: [{ type: "image", data: Data, mimeType: "image/png" }] };
      }
      return ToolResult(Result);
    }
  );
  return Server;
}

// src/index.js
var BrokerPort = parseInt(process.env.BC_BROKER_PORT ?? "3457", 10);
var MCPPort = parseInt(process.env.BC_MCP_PORT ?? "3456", 10);
var MCPHost = process.env.BC_MCP_HOST ?? "127.0.0.1";
var AccessToken = process.env.BC_ACCESS_TOKEN ?? "";
if (AccessToken === "") {
  console.error("BC_ACCESS_TOKEN environment variable is required");
  process.exit(1);
}
startBroker(BrokerPort, AccessToken);
var Transports = /* @__PURE__ */ Object.create(null);
var App = express();
App.use(express.json());
App.post("/mcp", async (Request, Response) => {
  const SessionId = Request.headers["mcp-session-id"];
  let Transport;
  switch (true) {
    case (SessionId != null && Transports[SessionId] != null):
      Transport = Transports[SessionId];
      break;
    case (SessionId == null && isInitializeRequest(Request.body)): {
      Transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID2(),
        onsessioninitialized: (Id) => {
          Transports[Id] = Transport;
        }
      });
      Transport.onclose = () => {
        if (Transport.sessionId != null) {
          delete Transports[Transport.sessionId];
        }
      };
      const Server = createServer(() => Transport.sessionId);
      await Server.connect(Transport);
      break;
    }
    default:
      Response.status(400).json({
        jsonrpc: "2.0",
        error: { code: -32e3, message: "Bad Request: no valid session ID provided" },
        id: null
      });
      return;
  }
  await Transport.handleRequest(Request, Response, Request.body);
});
async function handleSessionRequest(Request, Response) {
  const SessionId = Request.headers["mcp-session-id"];
  if (SessionId == null || Transports[SessionId] == null) {
    Response.status(400).send("Invalid or missing session ID");
    return;
  }
  await Transports[SessionId].handleRequest(Request, Response);
}
App.get("/mcp", handleSessionRequest);
App.delete("/mcp", handleSessionRequest);
App.get("/health", (_Request, Response) => {
  const Status = getStatus();
  Response.status(Status.connected ? 200 : 503).json(Status);
});
var HTTPServer = App.listen(MCPPort, MCPHost, () => {
  console.error(
    `BrowserCard-AI-Broker: MCP (Streamable HTTP) listening on http://${MCPHost}:${MCPPort}/mcp`
  );
});
HTTPServer.on("error", (Signal) => {
  if (Signal.code === "EADDRINUSE") {
    console.error(
      `FATAL: MCP port ${MCPPort} is already in use \u2014 another BrowserCard-AI-Broker instance might already be running. Exiting.`
    );
  } else {
    console.error("FATAL: HTTP server error:", Signal.message);
  }
  process.exit(1);
});
