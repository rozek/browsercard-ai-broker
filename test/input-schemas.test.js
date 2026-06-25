/**
 * Area 7 — Zod input schemas
 *
 * The schemas are defined inside index.js and not exported.
 * We capture them from the McpServer.tool() calls via the mock, then
 * call .safeParse() directly on the schema objects to verify validation.
 *
 * Tool registration shape: Server.tool(name, desc, { field: ZodSchema }, handler)
 * The captured third argument is a plain object whose values are Zod schemas.
 */

import { vi, describe, it, expect, beforeAll } from 'vitest'

//----------------------------------------------------------------------------//
//                         mocks (hoisted)                                     //
//----------------------------------------------------------------------------//

const { tools } = vi.hoisted(() => ({ tools: new Map() }))

vi.mock('../src/Broker.js', () => ({
  startBroker: vi.fn(),
  isConnected: vi.fn(() => true),
  getStatus:   vi.fn(),
  sendRequest: vi.fn(),
}))

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: class {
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

function schema (toolName, field) {
  return tools.get(toolName).schema[field]
}

//----------------------------------------------------------------------------//
//                   7a — DeckPropsSchema                                      //
//----------------------------------------------------------------------------//

describe('7a — DeckPropsSchema (via deck_patch)', () => {
  const DeckProps = () => schema('deck_patch', 'props')

  it('all optional fields omitted: valid', () => {
    expect(DeckProps().safeParse({}).success).toBe(true)
  })

  it('CardWidth as string: invalid', () => {
    expect(DeckProps().safeParse({ CardWidth: '600' }).success).toBe(false)
  })

  it('CardWidth as number: valid', () => {
    expect(DeckProps().safeParse({ CardWidth: 600 }).success).toBe(true)
  })
})

//----------------------------------------------------------------------------//
//                   7b — CardPropsSchema                                      //
//----------------------------------------------------------------------------//

describe('7b — CardPropsSchema (via card_patch)', () => {
  const CardProps = () => schema('card_patch', 'props')

  it('Alpha = 0.5: valid', () => {
    expect(CardProps().safeParse({ Alpha: 0.5 }).success).toBe(true)
  })

  it('Alpha = 1.1: invalid (max 1)', () => {
    expect(CardProps().safeParse({ Alpha: 1.1 }).success).toBe(false)
  })

  it('Alpha = -0.1: invalid (min 0)', () => {
    expect(CardProps().safeParse({ Alpha: -0.1 }).success).toBe(false)
  })

  it('Color = null: valid (nullable)', () => {
    expect(CardProps().safeParse({ Color: null }).success).toBe(true)
  })
})

//----------------------------------------------------------------------------//
//                  7c — WidgetPropsSchema                                     //
//----------------------------------------------------------------------------//

describe('7c — WidgetPropsSchema (via widget_patch)', () => {
  const WidgetProps = () => schema('widget_patch', 'props')

  it('TextAlign = "left": valid', () => {
    expect(WidgetProps().safeParse({ TextAlign: 'left' }).success).toBe(true)
  })

  it('TextAlign = "justify": invalid', () => {
    expect(WidgetProps().safeParse({ TextAlign: 'justify' }).success).toBe(false)
  })

  it('FontWeight = "bold": valid', () => {
    expect(WidgetProps().safeParse({ FontWeight: 'bold' }).success).toBe(true)
  })

  it('FontWeight = "heavy": invalid', () => {
    expect(WidgetProps().safeParse({ FontWeight: 'heavy' }).success).toBe(false)
  })

  it('Curvature = 1.0: valid', () => {
    expect(WidgetProps().safeParse({ Curvature: 1.0 }).success).toBe(true)
  })

  it('Curvature = 1.1: invalid (max 1)', () => {
    expect(WidgetProps().safeParse({ Curvature: 1.1 }).success).toBe(false)
  })
})

//----------------------------------------------------------------------------//
//                     7d — RectSchema                                         //
//----------------------------------------------------------------------------//

describe('7d — RectSchema (via widget_set_rect)', () => {
  const Rect = () => schema('widget_set_rect', 'rect')

  it('all four fields present and positive: valid', () => {
    expect(Rect().safeParse({ x: 10, y: 20, width: 100, height: 50 }).success).toBe(true)
  })

  it('width = 0: invalid (must be positive)', () => {
    expect(Rect().safeParse({ x: 10, y: 20, width: 0, height: 50 }).success).toBe(false)
  })

  it('missing x field: invalid (required)', () => {
    expect(Rect().safeParse({ y: 20, width: 100, height: 50 }).success).toBe(false)
  })
})

//----------------------------------------------------------------------------//
//                  7e — AnchorsSchema                                         //
//----------------------------------------------------------------------------//

describe('7e — AnchorsSchema (via widget_set_rect)', () => {
  const Anchors = () => schema('widget_set_rect', 'anchors')

  it('["left-width","top-height"]: valid', () => {
    expect(Anchors().safeParse(['left-width', 'top-height']).success).toBe(true)
  })

  it('["left-right","height-bottom"]: valid', () => {
    expect(Anchors().safeParse(['left-right', 'height-bottom']).success).toBe(true)
  })

  it('["invalid","top-height"]: invalid', () => {
    expect(Anchors().safeParse(['invalid', 'top-height']).success).toBe(false)
  })

  it('single-element array: invalid (tuple needs 2)', () => {
    expect(Anchors().safeParse(['left-width']).success).toBe(false)
  })
})

//----------------------------------------------------------------------------//
//                  7f — FindQuerySchema                                       //
//----------------------------------------------------------------------------//

describe('7f — FindQuerySchema (via find)', () => {
  const FindQuery = () => schema('find', 'query')

  it('empty object: valid', () => {
    expect(FindQuery().safeParse({}).success).toBe(true)
  })

  it('scope = "all": valid', () => {
    expect(FindQuery().safeParse({ scope: 'all' }).success).toBe(true)
  })

  it('scope = "decks": invalid', () => {
    expect(FindQuery().safeParse({ scope: 'decks' }).success).toBe(false)
  })

  it('widgetType = "button": valid', () => {
    expect(FindQuery().safeParse({ widgetType: 'button' }).success).toBe(true)
  })

  it('widgetType = "image": invalid', () => {
    expect(FindQuery().safeParse({ widgetType: 'image' }).success).toBe(false)
  })
})

//----------------------------------------------------------------------------//
//             7g — nested-card params (card_add / card_move)                  //
//----------------------------------------------------------------------------//

describe('7g — card_add.parent_id', () => {
  const ParentId = () => schema('card_add', 'parent_id')

  it('a string id: valid', () => {
    expect(ParentId().safeParse('bc-card-2').success).toBe(true)
  })
  it('null: valid (deck root)', () => {
    expect(ParentId().safeParse(null).success).toBe(true)
  })
  it('omitted (undefined): valid (optional)', () => {
    expect(ParentId().safeParse(undefined).success).toBe(true)
  })
  it('a number: invalid', () => {
    expect(ParentId().safeParse(7).success).toBe(false)
  })
})

describe('7h — card_move params', () => {
  it('card_id is a required string', () => {
    expect(schema('card_move', 'card_id').safeParse('bc-card-1').success).toBe(true)
    expect(schema('card_move', 'card_id').safeParse(undefined).success).toBe(false)
  })
  it('parent_id accepts string / null / omitted', () => {
    const P = schema('card_move', 'parent_id')
    expect(P.safeParse('bc-card-2').success).toBe(true)
    expect(P.safeParse(null).success).toBe(true)
    expect(P.safeParse(undefined).success).toBe(true)
  })
  it('index must be a non-negative integer when given', () => {
    const I = schema('card_move', 'index')
    expect(I.safeParse(0).success).toBe(true)
    expect(I.safeParse(-1).success).toBe(false)
    expect(I.safeParse(undefined).success).toBe(true)
  })
})
