---
name: browsercard-reference
description: BrowserCard data model and scripting API reference. Auto-apply whenever working with a BrowserCard deck — adds property and scripting knowledge that reduces exploratory tool calls.
---

# BrowserCard — Data Model & Scripting Reference

Use this reference to write correct `widget_add`, `widget_patch`, and `script_set` calls on the first try, without needing `widget_get` to look up property names.

---

## Data model overview

```
Deck
 ├── Script
 ├── Cards[]
 │    ├── Script
 │    └── Widgets[]
 │         ├── type: "button" | "field" | "shape" | "picture" | "generic"
 │         └── Script
 └── Extras (custom key-value, persisted)
```

IDs follow the pattern `bc-card-N` and `bc-widget-N`.

---

## Widget properties

### Shared by all types

| Property | Type | Notes |
|----------|------|-------|
| `Name` | string | display label |
| `Value` | string | persistent text/value content (**not** `Text`) |
| `visible` | boolean | show/hide |
| `enabled` | boolean | interactive |
| `Index` | number | stacking order (0 = backmost) |
| `Script` | string | script source |
| `FontSize` | number | px |
| `FontWeight` | `"normal"` \| `"bold"` | |
| `TextAlign` | `"left"` \| `"center"` \| `"right"` | |
| `Color` | string | foreground/text color (CSS) |
| `dontSearch` | boolean | exclude from deck search |

### Button

| Property | Type / Values |
|----------|---------------|
| `Variant` | `"rounded-rect"` \| `"rectangle"` \| `"oval"` \| `"shadow"` \| `"checkbox"` \| `"radio"` \| `"standard"` \| `"transparent"` |
| `showName` | boolean — show label text |
| `autoHilite` | boolean — auto-toggle on click |
| `Hilite` | boolean — current pressed/checked state |
| `sharedHilite` | boolean — shared highlight state |
| `IconId` | string \| null |

### Field

| Property | Type / Values |
|----------|---------------|
| `Variant` | `"opaque"` \| `"transparent"` \| `"shadow"` \| `"rectangle"` |
| `lockText` | boolean — prevent user editing |
| `scrolling` | boolean |
| `showLines` | boolean |
| `sharedText` | boolean — share content with other widgets |

### Shape

| Property | Type / Values |
|----------|---------------|
| `Variant` | `"rectangle"` \| `"rounded-rectangle"` \| `"oval"` \| `"line"` \| `"arc"` \| `"polygon"` |
| `FillColor` | string (CSS) |
| `BorderColor` | string (CSS) |
| `BorderWidth` | number (px) |
| `CornerRadius` | number (px, for `"rounded-rectangle"`, default 12) |
| `Sides` | number (for `"polygon"`, default 6) |
| `Curvature` | -1..1 (for `"arc"`, default 0.4) |
| `ArrowStart` | boolean (for `"line"` / `"arc"`) |
| `ArrowEnd` | boolean (for `"line"` / `"arc"`) |

### Picture

| Property | Type / Values |
|----------|---------------|
| `Variant` | `"scale-aspect-fill"` \| `"scale-aspect-fit"` \| `"scale-to-fill"` \| `"actual-size"` \| `"center"` |
| `ImageData` | string — URL or data-URI |
| `actualWidth` | number (intrinsic width) |
| `actualHeight` | number (intrinsic height) |

### Generic (custom widgets)

| Property | Type |
|----------|------|
| `Configuration` | `Record<string, unknown>` — free-form JSON object, arbitrary keys |

`Configuration` is exposed directly as a named parameter inside generic widget scripts.

---

## Scripting API

Scripts run in a special function context. All symbols below are pre-injected as named parameters — no imports needed.

### Self-reference

```js
me          // proxy for this Visual (Deck / Card / Widget)
my          // alias for me
I           // alias for me
me.own      // private object — not serialized, changes don't trigger re-render
```

### Event handling

```js
on('click', () => { ... })       // button clicked
on('change', (value) => { ... }) // field value changed by user
on('render', () => html`...`)    // return Preact/htm template; called on every render
on('update', () => { ... })      // before render
on('ready', () => { ... })       // after full initialization
on('obsolete', () => { ... })    // before teardown — last chance to save state
```

### Triggering events

```js
trigger('myEvent', arg1, arg2)   // fire event, bubbles up card → deck
triggered('myEvent', arg1)       // synonym for trigger
```

### Navigation

```js
go('Card Name')      // by name
go(2)                // by 0-based index
go(nextCard)         // nextCard | prevCard | firstCard | lastCard
openURL('https://…') // open in new tab
```

### Card & widget access

```js
Widget('Name')          // get widget by name on current card
Widget(0)               // by 0-based index on current card
Card('Name')            // get card reference by name
Card(2)                 // by 0-based index
CardCount()             // total number of cards

// Reading from current card context:
me.Card.Name            // name of current card
me.Card.WidgetList      // all widgets on current card
me.Deck.Name            // deck name
```

### Timers (auto-cleared on teardown)

```js
after(500, () => { ... })    // one-time, after 500 ms
every(1000, () => { ... })   // repeating every 1000 ms
```

### Dialogs

```js
const btn = await answer('Question?', 'Yes', 'No', 'Cancel')
const input = await ask('Enter value:', 'default')  // returns null on cancel
```

### Persistence

```js
saveDeck()   // save deck to IndexedDB (async)
```

### Console

```js
print('msg')    // write without newline
println('msg')  // write with newline
clearConsole()
```

### Custom widget rendering (generic type)

```js
on('render', () => html`<div style="color:${me.Color}">${me.Value}</div>`)
// html is the htm/preact tagged template literal
```

### Behaviors

```js
behaveLike('https://…/behavior.js')   // load external behavior (one per Visual)
```

---

## Script target format for script_set / script_get

```
"deck"                          → deck script
"bc-card-3"                     → card script
"bc-card-3/bc-widget-7"         → widget script
```

---

## Geometry / anchoring

`widget_set_rect` takes `{ x, y, width, height }` plus optional `anchors` array:

| Anchor (horizontal) | Meaning |
|---------------------|---------|
| `"left-width"` | fixed left + fixed width (default) |
| `"left-right"` | fixed left + fixed right (stretches) |
| `"width-right"` | fixed width + anchored to right |

| Anchor (vertical) | Meaning |
|-------------------|---------|
| `"top-height"` | fixed top + fixed height (default) |
| `"top-bottom"` | fixed top + fixed bottom (stretches) |
| `"height-bottom"` | fixed height + anchored to bottom |

---

## Extras (custom persistent state on any element)

```
extras_get("bc-card-2")
extras_set("bc-card-2/bc-widget-5", "score", 42)
extras_delete("deck", "tempKey")
```

Extras are written by scripts via the `me` proxy and persisted in the deck JSON alongside standard fields.
