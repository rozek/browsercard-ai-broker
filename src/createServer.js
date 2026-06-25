/*******************************************************************************
*                                                                              *
*                  BrowserCard-AI-Broker — MCP Server Factory                  *
*                                                                              *
*******************************************************************************/

  import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
  import { z }         from 'zod'
  import {
    getStatus, sendRequest
  } from './Broker.js'

//----------------------------------------------------------------------------//
//                                  Helpers                                   //
//----------------------------------------------------------------------------//

/**** asText — serialises any value to a plain string for MCP text content ****/

  function asText (Value) {
    return typeof Value === 'string'
      ? Value
      : JSON.stringify(Value ?? null, null, 2)
  }

/**** ToolResult — wraps a value in an MCP text-content response ****/

  function ToolResult (Value) {
    return { content:[ { type:'text', text:asText(Value) } ] }
  }

/**** proxy — forwards a request to BC and returns a ToolResult ****/

  async function proxy (Method, Params = {}) {
    const Result = await sendRequest(Method, Params)
    return ToolResult(Result)
  }

//----------------------------------------------------------------------------//
//                               Input Schemas                                //
//----------------------------------------------------------------------------//

  const DeckPropsSchema = z.object({
    Name:                z.string().optional(),
    readOnly:            z.boolean().optional(),
    swipeToAdjacentCard: z.boolean().optional(),
    Script:              z.string().optional(),
    CardWidth:           z.number().optional(),
    CardHeight:          z.number().optional(),
    SnapToGrid:          z.boolean().optional(),
    GridWidth:           z.number().optional(),
    GridHeight:          z.number().optional(),
  })

  const CardPropsSchema = z.object({
    Name:       z.string().optional(),
    Color:      z.string().nullable().optional(),
    Alpha:      z.number().min(0).max(1).optional(),
    dontSearch: z.boolean().optional(),
    Script:     z.string().optional(),
  })

  const WidgetPropsSchema = z.object({
    Name:          z.string().optional(),
    visible:       z.boolean().optional(),
    Script:        z.string().optional(),
    Value:         z.string().optional(),
    showName:      z.boolean().optional(),
    autoHilite:    z.boolean().optional(),
    enabled:       z.boolean().optional(),
    sharedHilite:  z.boolean().optional(),
    Hilite:        z.boolean().optional(),
    IconId:        z.string().nullable().optional(),
    lockText:      z.boolean().optional(),
    scrolling:     z.boolean().optional(),
    showLines:     z.boolean().optional(),
    dontSearch:    z.boolean().optional(),
    sharedText:    z.boolean().optional(),
    TextAlign:     z.enum([ 'left','center','right' ]).optional(),
    FontSize:      z.number().optional(),
    FontWeight:    z.enum([ 'normal','bold' ]).optional(),
    Color:         z.string().optional(),
    FillColor:     z.string().optional(),
    BorderColor:   z.string().optional(),
    BorderWidth:   z.number().optional(),
    ArrowStart:    z.boolean().optional(),
    ArrowEnd:      z.boolean().optional(),
    Curvature:     z.number().min(-1).max(1).optional(),
    Sides:         z.number().int().optional(),
    CornerRadius:  z.number().optional(),
    ImageData:     z.string().optional(),
    actualWidth:   z.number().optional(),
    actualHeight:  z.number().optional(),
    Configuration: z.record(z.unknown()).optional(),
  })

  const RectSchema = z.object({
    x:      z.number(),
    y:      z.number(),
    width:  z.number().positive(),
    height: z.number().positive(),
  })

  const AnchorsSchema = z.tuple([
    z.enum([ 'left-width','left-right','width-right' ]),
    z.enum([ 'top-height','top-bottom','height-bottom' ]),
  ])

  const FindQuerySchema = z.object({
    scope:          z.enum([ 'cards','widgets','all' ]).optional(),
    namePattern:    z.string().optional(),
    widgetType:     z.enum([ 'button','field','shape','picture','generic' ]).optional(),
    valueContains:  z.string().optional(),
    scriptContains: z.string().optional(),
  })

//----------------------------------------------------------------------------//
//                              public Interface                              //
//----------------------------------------------------------------------------//

/**** createServer — builds a fresh McpServer with all BrowserCard tools ****/

  export function createServer (getSessionId = () => undefined) {
    const Server = new McpServer({ name:'BrowserCard-AI-Broker', version:'1.1.0' })

    const registerTool = Server.tool.bind(Server)

    Server.tool = (Name, ...Rest) => {
      const Handler = Rest.pop()            // handler is always the last argument

      const loggedHandler = (...Args) => {
        const Client  = Server.server.getClientVersion?.()
        const Session = getSessionId() ?? '?'
        const Origin  = Client?.name == null
          ? `session=${Session}`
          : `${Client.name}@${Client.version ?? '?'} session=${Session}`
        console.error(`[tool] ${new Date().toISOString()} ${Origin} → ${Name}`)
        return Handler(...Args)
      }

      return registerTool(Name, ...Rest, loggedHandler)
    }

  /**** group 1 — connection ****/

    Server.tool(
      'connection_status',
      'Returns the current connection status. ' +
      'This is the only tool that works without a connected BrowserCard instance.',
      {},
      async () => ToolResult(getStatus())
    )

  /**** group 2 — deck ****/

    Server.tool(
      'deck_get',
      'Returns the metadata properties of the currently loaded deck ' +
      '(name, dimensions, grid settings, script, etc.).',
      {},
      async () => proxy('deck_get')
    )

    Server.tool(
      'deck_patch',
      'Updates one or more metadata properties of the currently loaded deck.',
      { props:DeckPropsSchema },
      async ({ props }) => proxy('deck_patch', { props })
    )

    Server.tool(
      'deck_save',
      'Instructs BrowserCard to persist the current deck state to its internal storage (IndexedDB).',
      {},
      async () => proxy('deck_save')
    )

  /**** group 3 — navigation ****/

    Server.tool(
      'list_cards',
      'Lists all cards in the deck (depth-first, parents before children). Each entry has ' +
      'id, name, parent_id (null at deck root), depth, path (ancestor names + own name ' +
      'joined by "/"), widget_count, child_count and whether a script is present.',
      {},
      async () => proxy('list_cards')
    )

    Server.tool(
      'list_widgets',
      'Lists all widgets on a card with id, name, type, visibility, and pixel position.',
      { card_id:z.string().describe('ID of the card to inspect') },
      async ({ card_id }) => proxy('list_widgets', { card_id })
    )

    Server.tool(
      'find',
      'Searches the deck for cards or widgets matching one or more criteria.',
      { query:FindQuerySchema },
      async ({ query }) => proxy('find', { query })
    )

  /**** group 4 — cards ****/

    Server.tool(
      'card_get',
      'Returns the properties of a card, excluding its widgets.',
      { card_id:z.string() },
      async ({ card_id }) => proxy('card_get', { card_id })
    )

    Server.tool(
      'card_patch',
      'Updates one or more properties of a card.',
      { card_id:z.string(), props:CardPropsSchema },
      async ({ card_id, props }) => proxy('card_patch', { card_id, props })
    )

    Server.tool(
      'card_add',
      'Adds a new card to the deck and returns its generated id. With parent_id the new ' +
      'card becomes a child of that card; without it (or null) the card is added at the ' +
      'deck root. index is the 0-based position within the destination (sibling) list; ' +
      'the card is appended when index is omitted. A "/" in props.Name is stripped (it is ' +
      'reserved as the card-path separator).',
      {
        props:     CardPropsSchema,
        parent_id: z.string().nullable().optional()
          .describe('id of the parent card; null/omitted = deck root'),
        index:     z.number().int().optional(),
      },
      async ({ props, parent_id, index }) => proxy('card_add', { props, parent_id, index })
    )

    Server.tool(
      'card_delete',
      'Deletes a card AND its entire subtree (all nested cards and their widgets, cascade). ' +
      'To keep nested cards, move them out first with card_move.',
      { card_id:z.string() },
      async ({ card_id }) => proxy('card_delete', { card_id })
    )

    Server.tool(
      'card_reorder',
      'Moves a card to a new 0-based position within its own sibling list ' +
      '(relative to the cards that share the same parent).',
      { card_id:z.string(), new_index:z.number().int().min(0) },
      async ({ card_id, new_index }) => proxy('card_reorder', { card_id, new_index })
    )

    Server.tool(
      'card_move',
      'Moves a card (together with its whole subtree) under a new parent. parent_id ' +
      'null/omitted moves the card to the deck root. index is the 0-based position within ' +
      'the destination sibling list. Fails if the card or parent is unknown, or if the ' +
      'move would create a cycle (moving a card under itself or one of its descendants).',
      {
        card_id:   z.string(),
        parent_id: z.string().nullable().optional()
          .describe('id of the new parent card; null/omitted = deck root'),
        index:     z.number().int().min(0).optional(),
      },
      async ({ card_id, parent_id, index }) => proxy('card_move', { card_id, parent_id, index })
    )

  /**** group 5 — widgets ****/

    Server.tool(
      'widget_get',
      'Returns all properties of a widget, including type-specific fields.',
      { card_id:z.string(), widget_id:z.string() },
      async ({ card_id, widget_id }) => proxy('widget_get', { card_id, widget_id })
    )

    Server.tool(
      'widget_patch',
      'Updates one or more properties of a widget. The widget type is immutable.',
      { card_id:z.string(), widget_id:z.string(), props:WidgetPropsSchema },
      async ({ card_id, widget_id, props }) =>
        proxy('widget_patch', { card_id, widget_id, props })
    )

    Server.tool(
      'widget_add',
      'Adds a new widget to a card and returns its generated id. ' +
      'Without a rect, the widget is centred on the card.',
      {
        card_id: z.string(),
        type:    z.enum([ 'button','field','shape','picture','generic' ]),
        props:   WidgetPropsSchema.optional(),
        rect:    RectSchema.optional(),
        index:   z.number().int().optional(),
      },
      async ({ card_id, type, props, rect, index }) =>
        proxy('widget_add', { card_id, type, props, rect, index })
    )

    Server.tool(
      'widget_delete',
      'Deletes a widget from a card.',
      { card_id:z.string(), widget_id:z.string() },
      async ({ card_id, widget_id }) => proxy('widget_delete', { card_id, widget_id })
    )

    Server.tool(
      'widget_transfer',
      'Moves a widget from one card to another, preserving all its properties.',
      {
        src_card_id: z.string(),
        widget_id:   z.string(),
        dst_card_id: z.string(),
      },
      async ({ src_card_id, widget_id, dst_card_id }) =>
        proxy('widget_transfer', { src_card_id, widget_id, dst_card_id })
    )

    Server.tool(
      'widget_reorder',
      'Moves a widget to a new stacking position (0-based) within its card. ' +
      '0 = backmost, Widgets.length-1 = frontmost. Out-of-range values are clamped.',
      { card_id:z.string(), widget_id:z.string(), new_index:z.number().int().min(0) },
      async ({ card_id, widget_id, new_index }) =>
        proxy('widget_reorder', { card_id, widget_id, new_index })
    )

  /**** group 6 — geometry ****/

    Server.tool(
      'widget_get_rect',
      'Returns the position and size of a widget as {x, y, width, height} in pixels, ' +
      'abstracting the internal Anchors/Offsets representation.',
      { card_id:z.string(), widget_id:z.string() },
      async ({ card_id, widget_id }) => proxy('widget_get_rect', { card_id, widget_id })
    )

    Server.tool(
      'widget_set_rect',
      'Sets the position and size of a widget in pixels. ' +
      'Translates to BrowserCard\'s Anchors/Offsets internally.',
      {
        card_id:   z.string(),
        widget_id: z.string(),
        rect:      RectSchema,
        anchors:   AnchorsSchema.optional()
          .describe('defaults to ["left-width", "top-height"] when omitted'),
      },
      async ({ card_id, widget_id, rect, anchors }) =>
        proxy('widget_set_rect', { card_id, widget_id, rect, anchors })
    )

  /**** group 7 — scripting ****/

    Server.tool(
      'script_get',
      'Returns the script of an element. ' +
      'target: "deck" | card_id | "card_id/widget_id".',
      { target:z.string() },
      async ({ target }) => proxy('script_get', { target })
    )

    Server.tool(
      'script_set',
      'Replaces the script of an element. ' +
      'target: "deck" | card_id | "card_id/widget_id".',
      { target:z.string(), script:z.string() },
      async ({ target, script }) => proxy('script_set', { target, script })
    )

  /**** group 8 — extras ****/

    Server.tool(
      'extras_get',
      'Returns all non-schema properties of an element — custom state written by scripts ' +
      'via the "me" proxy and persisted alongside the standard fields in the deck JSON.',
      { target:z.string() },
      async ({ target }) => proxy('extras_get', { target })
    )

    Server.tool(
      'extras_set',
      'Writes a custom property on an element. Rejects reserved schema key names.',
      { target:z.string(), key:z.string(), value:z.any() },
      async ({ target, key, value }) => proxy('extras_set', { target, key, value })
    )

    Server.tool(
      'extras_delete',
      'Deletes a custom property from an element.',
      { target:z.string(), key:z.string() },
      async ({ target, key }) => proxy('extras_delete', { target, key })
    )

  /**** group 9 — live interaction ****/

    Server.tool(
      'live_eval',
      'Evaluates a JavaScript expression in the BrowserCard scripting context and returns the result. ' +
      'Has access to the full BC API: go, Widget, send, me, my, etc.',
      { expression:z.string() },
      async ({ expression }) => proxy('live_eval', { expression })
    )

    Server.tool(
      'live_send',
      'Sends a BrowserCard message to an element. ' +
      'target: "deck" | card_id | "card_id/widget_id".',
      {
        target:  z.string(),
        message: z.string(),
        args:    z.array(z.any()).optional(),
      },
      async ({ target, message, args }) => proxy('live_send', { target, message, args })
    )

    Server.tool(
      'live_navigate',
      'Navigates to a card by name, id, or 0-based index.',
      { card:z.union([ z.string(), z.number() ]) },
      async ({ card }) => proxy('live_navigate', { card })
    )

    Server.tool(
      'live_screenshot',
      'Captures the current rendered state of the connected BrowserCard as a PNG image.',
      {},
      async () => {
        const Result = await sendRequest('live_screenshot')
        const Prefix = 'data:image/png;base64,'
        if ((typeof Result === 'string') && Result.startsWith(Prefix)) {
          const Data = Result.slice(Prefix.length)
          return { content:[ { type:'image', data:Data, mimeType:'image/png' } ] }
        }
        return ToolResult(Result)
      }
    )

    return Server
  }
