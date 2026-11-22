# Porting the Flash client's views to the new client

The new client (this folder) is a JavaScript rewrite of EvonyClient1921.swf that looks and behaves like the
original. It talks to the local server (`/home/claude/evony/server`) over a JSON WebSocket with the same
`{cmd, data}` messages the Flash client sends as AMF3.

The Flash client was decompiled to `/home/claude/evony/decomp/scripts/scripts` (AS3). Every MXML view there has
been extracted to `src/layouts/<full.class.Name>.json`: its components, ids, positions, sizes, styles, events and
data bindings. **You don't redraw any window.** `FlexView` draws the layout exactly as Flex did. What you port is
each view's *code*: the AS methods that fill it in, react to clicks and talk to the server.

## How a view works

```tsx
// src/views/barrack/Barrack.tsx
import { viewCode, type UseHook } from '../../ui/flex/FlexView';
const useBarrack: UseHook = (api, params) => {
  // React hooks are fine here (useEffect, useSelect...). Return:
  return {
    vars: { needAllTime: 120, remainAmount: 3, buildingBean: bean },   // what the layout's bindings read
    on: { ___Barrack_Button1_click: () => {...}, 'queueList.itemClick': e => {...} },  // event handlers
  };
};
export function register(){ viewCode.set('view.module.barrack.Barrack', useBarrack); }
```

Every `.tsx` file under `src/views/` is loaded automatically and its `register()` called.

- **Bindings are automatic.** The layout keeps each binding's AS expression, for example
  `Lang.msg("等待队列") + ": " + this.remainAmount + "/" + (this.buildingBean.level - this.produceAmount)`, and
  `FlexView` evaluates it on every render with your `vars`. Supply the variables under the names the AS class uses
  (`remainAmount`, `buildingBean`...). Bare names and `this.x` both read `vars`. `Lang`, `UIUtil`, `Context`,
  constants classes (`TFConstants.T_MILITIA`), `ImageManager`, `PlayerInfoTypeManager`, the `*EumDefine` tables and
  other components' properties (`skip_btn.visible`) all resolve. Beans are wrapped so AS accessors work:
  `castle.buildingsArray` reads `castle.buildings`, `bean.getHeros(0)` reads `bean.heros[0]`.
- **Events**: the layout names each handler as the AS did (`"click":"__btnUpgrade_click"`). Put a function under that
  name in `on`, or use `"<id>.<event>"`. Events: click, change, itemClick (lists, button bars: `e.index`, `e.item`),
  enter (text inputs), mouseOver/mouseOut, doubleClick.
- **Components by id** (the AS `this.someId.prop = x`): `api.set('someId', { text: 'x', visible: false })`, and read
  them back with `api.get('someId').text` (text inputs keep what the player typed there, check boxes `selected`,
  button bars and lists `selectedIndex`, ViewStacks `selectedIndex` or `selectedChild: '<child id>'`). The view's
  own properties: `api.set('#self', {...})`.
- **Lists and grids**: `api.set('myGrid', { dataProvider: rows })`. A column's item renderer (an
  `..._inlineComponentN` class) is drawn from its own layout with `vars.data` = the row and `vars.outerDocument` =
  the parent view's vars. Give a renderer code with `viewCode.set('<renderer class>', hook)` when its AS does more
  than bind.
- **Nested views** (a component whose type is another of the client's classes) are drawn from their own layout with
  their own registered code. Their properties from the parent layout arrive as `params`.
- **Base classes**: an MXML view that extends another MXML view gets the base's children and bindings too.

## AS to TypeScript

| Flash client | New client |
|---|---|
| `Lang.msg("键", a, b)` | `msg('键', a, b)` from `src/data/client` |
| `ActionFactory.getInstance().getCastleCommands().upgradeBuilding(castleId, pos, onDone)` | `cmd('castle.upgradeBuilding', { castleId, positionId: pos }).then(onDone)` from `src/net/cmd`. The parameter names are in `src/net/protocol.ts` (`Requests`), from the client's own command classes. The reply has `ok` (1 = done) and `errorMsg`. |
| `ResponseDispatcher...addEventListener(SERVER_X, f)` (pushes) | `useEffect(() => net.on('server.X', f), [])` (`src/net/socket`) |
| `MsgDispacther` events | `bus.on(name, f)` / `bus.emit(name, ...)` (`src/state/store`) |
| `Context.getInstance().getCurCastle()` | `curCastle()`, or in a hook `useSelect(game, s => ...)` (`src/state/game`) |
| `Context...getPlayerBean().playerInfo`, `.itemsArray`, `.buffsArray` | `game.get().info`, `.items`, `.buffs`; armies `selfArmys`... |
| `AlertWin.show(text, callback, yes, no)` | `alertWin(text, yes => ...)` (`src/ui/windows/alert`) |
| `SomeWin.show()` / `PopUpManager.addPopUp(win)` | `popupView('view.module.x.SomeWin', useSomeWin, { params })` (`src/ui/windows/popups`), which returns a close function; inside, `api.close()` |
| `AllWindows.switchToFuncWindow(MailWin.EVENT_SHOW, data)` | `switchToFuncWindow('MailWin.open', data)`; the open window reads `windows.get().data` (`src/ui/windows/allWindows`). The event strings are in `src/data/constants.json` (`<Class>.EVENT_SHOW`). |
| A building window's page (`onShowEvent(buildingBean)`) | `useSelect(buildingWin, s => s.bean)` from `src/views/castle/BuildingInfoWin` |
| `Timer` | `useEffect` with `setInterval`, or `onTick` (`src/state/clock`, one shared second) |
| Countdown labels | `useCountdownRef(endMs)` from `src/state/clock`, or the registered `view.ui.RemainTimeLabel` |
| `UIUtil.FormatInt`, `timeToString` | `formatInt`, `timeToString` (`src/state/clock`); conditions: `src/shims/conditions` |
| `BuildingEumDefine`, `TroopEumDefine`, `ItemEumDefine`... | `src/shims/eum.ts` (same method names) |
| `ImageManager`, `PlayerInfoTypeManager`, `BuffManager`, `Coordinate` | `src/shims/factory.ts` |
| A city's resources now | `liveResource(castle)` (`src/shims/resources`) |
| Constants (`BuildingConstants.TYPE_BARRACK`) | `import C from '../../data/constants.json'` then `C.BuildingConstants.TYPE_BARRACK` |
| `SharedObject.getLocal` | `localStorage`, wrapped in try/catch |
| `ExternalInterface`, Facebook, `TargetCount`, digi, visitor (`bVisitor`) code | leave out |

Beans from the server are plain JSON: arrays are plain arrays (`castle.buildings`, not `buildingsArray`). Types are
in `src/net/protocol.ts`. Server time: `serverNow()`. Bean times (`endTime`) are server milliseconds.

## Where to look

- The AS: `/home/claude/evony/decomp/scripts/scripts/view/...` (class `view.module.mail.MailWin` is
  `view/module/mail/MailWin.as`).
- `node tools/asfn.mjs <file.as>` lists a class's functions without the binding boilerplate;
  `node tools/asfn.mjs <file.as> name1 name2 /regex/` prints them.
- A layout: `node -e "const v=require('./src/layouts/view.module.mail.MailWin.json'); ..."`; or read the JSON.
- What the server does with a command: `/home/claude/evony/server/src/game/handlers/*.js` and the modules they call.
  The server is the reference for behaviour: if the client and the server disagree, follow the client's AS for what
  the window shows and sends, and note the difference in your report.
- Examples already done: `src/views/main/MainWin.tsx`, `src/views/castle/BuildingInfoWin.tsx`,
  `src/views/castle/DestrctChoiceWin.tsx`, `src/ui/windows/alert.tsx`, `src/views/ui/labels.tsx`.

## Rules

- Port faithfully: same texts (always through `msg()` with the AS's Lang keys), same rules for what's enabled,
  same commands and parameters, same confirmations. Leave out Facebook, visitor, digi, tutorial-guide
  (`GuideStep`/`needUserGuide` branches) and analytics code.
- Only add files under your own folders (named in your task) and new files in `src/shims/` or `src/views/ui/` for
  helpers others will reuse. **Don't edit** `src/ui/flex/*`, `src/state/*`, `src/net/*`, `src/App.tsx`,
  `src/views/main/*` or another task's folders: other people are working in the same tree right now. If the
  framework is missing something, work around it in your module (a `custom.set(type, Component)` React component for
  a control the renderer can't draw) and describe what you needed in your report.
- No art or text from the game goes into the source: art is loaded at run time from the server
  (`<Img source="images/..."/>`, `getUrl`), texts through `msg()`.
- `npx tsc --noEmit` must pass for your files.

## Checking your work

Each task has its own ports. With HTTP port `P` and Vite port `V`:

```
node tools/serve.cjs /tmp/<you>/data P 10 &        # the server (game speed 10), game port P+1000
EVONY_SERVER=http://127.0.0.1:P VITE_PORT=V npx vite &   # the client from source, reloads on save
node tools/check.cjs http://127.0.0.1:V/play/ /tmp/<you>/shot.png '[{"login":"Tester"},{"js":"__evony.building(2)"},{"wait":1500},{"texts":"Barrack"}]'
```

`window.__evony` has `game`, `windows`, `cmd`, `net`, `switchToFuncWindow`, `switchToBuildingWindow`,
`building(typeId)` (opens the first building of that type in the current city), `castle()` and `popupView`.
A new lord has only a Town Hall: build what you need with `__evony.cmd('castle.newBuilding', {castleId,
positionId, buildingType})`, and get resources, items, troops or research from the server's debug menu:
`http://127.0.0.1:P/coins?user=<Name>&fill=100000000` (`&give=<item name>&n=10`, `&troop=all&tn=1000`,
`&tech=all&tl=10`). At speed 10, timers run ten times faster. There's no art here, so windows show without their
skin images; check texts, values, enabled states and what happens when you click. Look at the screenshot.

Stop your server and Vite when you're done (kill the PIDs you started; don't `pkill -f` with a pattern).

## Report

When you finish, report: the views you ported (class names), anything you left out and why, any behaviour you
weren't sure of, and anything the framework needed that you worked around.
