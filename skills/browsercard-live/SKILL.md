---
name: browsercard-live
description: Inspect and modify a live BrowserCard deck via the BrowserCard-AIBroker MCP server. Apply when the user wants to read, change, or interact with a running BrowserCard instance — e.g. "add a card to the open deck", "change the widget text", "navigate to card 2", "take a screenshot", "run a script on the deck".
---

# Skill: browsercard-live

Work with a live, running BrowserCard instance via the BrowserCard-AIBroker MCP server.

---

> **See also:** `browsercard-reference` skill — full widget property reference and complete scripting API (apply it alongside this skill to avoid exploratory `widget_get` calls).

## Prerequisites

The MCP server (`BrowserCard-AIBroker`) must be running and BrowserCard must be open in a browser tab. The server exposes 30 tools. All tools except `connection_status` require an active connection.

---

## Step 1 — Check connection

**Always start with `connection_status`** before any other tool call.

```
connection_status()
```

- `connected: true` → proceed
- `connected: false` → tell the user to open BrowserCard and connect via "Deck menu → MCP Settings…", then retry

The response also gives `deck_name` and `current_card` — use them for orientation.

---

## Step 2 — Understand the deck structure

Before making any changes, build a mental model of the deck:

```
deck_get()              → deck metadata (name, dimensions, grid, script)
list_cards()            → all cards with id, name, widget count, has_script
list_widgets(card_id)   → all widgets on a card with id, name, type, position
```

Only call `list_widgets` for cards you actually need to work on. Do not dump all cards upfront.

---

## Tool reference

### Connection (group 1)

| Tool | Description |
|------|-------------|
| `connection_status` | Connection state, deck name, current card. Works without BC. |

### Deck (group 2)

| Tool | Key params |
|------|-----------|
| `deck_get` | — |
| `deck_patch` | `props: DeckProps` |
| `deck_save` | — (persists to IndexedDB) |

**DeckProps** (all optional): `Name`, `readOnly`, `swipeToAdjacentCard`, `Script`, `CardWidth`, `CardHeight`, `SnapToGrid`, `GridWidth`, `GridHeight`

### Navigation (group 3)

| Tool | Key params |
|------|-----------|
| `list_cards` | — |
| `list_widgets` | `card_id` |
| `find` | `query: FindQuery` |

**FindQuery** (all optional): `scope` (`cards`/`widgets`/`all`), `namePattern`, `widgetType`, `valueContains`, `scriptContains`

### Cards (group 4)

| Tool | Key params |
|------|-----------|
| `card_get` | `card_id` |
| `card_patch` | `card_id`, `props: CardProps` |
| `card_add` | `props: CardProps`, `parent_id?` (null/omitted = deck root), `index?` (0-based, appends if omitted) |
| `card_delete` | `card_id` (cascade: deletes the whole subtree) |
| `card_reorder` | `card_id`, `new_index` (relative to the card's siblings) |
| `card_move` | `card_id`, `parent_id?` (null = deck root), `index?` — re-parents a card with its whole subtree, rejects cycles |

**CardProps** (all optional): `Name`, `Color` (CSS or null), `Alpha` (0–1), `dontSearch`, `Script`

**Nested cards**: cards form a hierarchy — `list_cards` reports each card's `parent_id`, `depth` and `path` (`/`-joined ancestor names). Address cards by their stable `id`; `path` is read-only convenience.

### Widgets (group 5)

| Tool | Key params |
|------|-----------|
| `widget_get` | `card_id`, `widget_id` |
| `widget_patch` | `card_id`, `widget_id`, `props: WidgetProps` |
| `widget_add` | `card_id`, `type`, `props?`, `rect?` |
| `widget_delete` | `card_id`, `widget_id` |
| `widget_transfer` | `src_card_id`, `widget_id`, `dst_card_id` |
| `widget_reorder` | `card_id`, `widget_id`, `new_index` (stacking order, 0 = backmost, clamped) |

**Widget types**: `button`, `field`, `shape`, `picture`, `generic`

**WidgetProps** (all optional, selection): `Name`, `Value` (text content), `visible`, `enabled`, `Script`, `FontSize`, `FontWeight`, `TextAlign`, `Color`, `FillColor`, `BorderColor`, `BorderWidth`, `Hilite`, `showName`, `autoHilite`, `sharedHilite`, `ImageData`, `Configuration`

### Geometry (group 6)

| Tool | Key params |
|------|-----------|
| `widget_get_rect` | `card_id`, `widget_id` → `{x, y, width, height}` in px |
| `widget_set_rect` | `card_id`, `widget_id`, `rect: {x,y,width,height}`, `anchors?` |

**anchors** defaults to `["left-width", "top-height"]` (fixed position and size).
Other options: `left-right` (stretches horizontally), `width-right` (anchored right), `top-bottom`, `height-bottom`.

### Scripting (group 7)

| Tool | Key params |
|------|-----------|
| `script_get` | `target` |
| `script_set` | `target`, `script` |

**target** format:
- `"deck"` → deck script
- `"bc-card-1"` → card script (use card id)
- `"bc-card-1/bc-widget-3"` → widget script

### Extras (group 8)

Custom key-value state written by scripts and persisted in the deck JSON.

| Tool | Key params |
|------|-----------|
| `extras_get` | `target` |
| `extras_set` | `target`, `key`, `value` |
| `extras_delete` | `target`, `key` |

### Live interaction (group 9)

| Tool | Description |
|------|-------------|
| `live_eval` | Evaluate a JS expression in BC context. Has access to full BC API: `go`, `Widget`, `send`, `me`, `my`, etc. |
| `live_send` | Send a BC message to an element: `target`, `message`, `args?` |
| `live_navigate` | Navigate to a card by name, id, or 0-based index |
| `live_screenshot` | Capture the current rendered state as a PNG image |

---

## Common patterns

### Inspect everything on a card

```
list_widgets(card_id: "bc-card-2")
→ pick a widget_id
widget_get(card_id: "bc-card-2", widget_id: "bc-widget-5")
widget_get_rect(card_id: "bc-card-2", widget_id: "bc-widget-5")
```

### Add a button at a specific position

```
widget_add(
  card_id: "bc-card-1",
  type: "button",
  props: { Name: "Next", Text: "Next →", autoHilite: true, enabled: true, visible: true },
  rect: { x: 490, y: 410, width: 100, height: 30 }
)
→ returns generated widget_id
```

### Modify widget text and style

```
widget_patch(
  card_id: "bc-card-1",
  widget_id: "bc-widget-3",
  props: { Value: "Hello World", FontSize: 18, FontWeight: "bold", TextAlign: "center" }
)
```

### Set a click handler on a button

```
script_set(
  target: "bc-card-1/bc-widget-3",
  script: "on('click', () => { go('Next Card') })"
)
```

### Navigate to a card and take a screenshot

```
live_navigate(card: "Intro")
live_screenshot()
```

### Evaluate an expression in BC context

```
live_eval(expression: "Widget('Score').Text")
live_eval(expression: "my.Card.Name")
```

### Find widgets by type or text

```
find(query: { scope: "widgets", widgetType: "button" })
find(query: { scope: "all", valueContains: "Next" })
find(query: { scope: "cards", namePattern: "Quiz" })
```

### Save changes

Always call `deck_save()` after structural changes if persistence matters. Without it, changes live only in memory until the user saves manually.

---

## BrowserCard scripting API (for live_eval and script_set)

```js
go('Card Name')         // navigate by name
go(2)                   // navigate by 0-based index
Widget('Name')          // get widget by name on current card
Widget('Name').Text      // read widget text
send('Name', 'click')   // send message to widget
my.Card.Name            // name of current card (from widget script)
my.Applet.Name          // deck name
me.Text = 'new text'    // set own widget text (widget script)
```

---

## Error handling

- If a tool returns an error about a missing ID, call `list_cards()` / `list_widgets()` again — IDs may have changed.
- If `sendRequest` times out, the BC tab may be busy or unresponsive. Check `connection_status` and ask the user to reload.
- Do not call `widget_patch` to change a widget's `type` — the type is immutable. Use `widget_delete` + `widget_add` instead.

---

## Trigger examples

- `/browsercard-live`
- "Add a 'Back' button to the first card"
- "What cards does the open deck have?"
- "Change the title widget text to 'Welcome'"
- "Navigate to card 3 and take a screenshot"
- "Set the deck background to blue"
- "Write a click handler that goes to the next card"
- "Find all buttons in the deck"
- "Save the deck"
