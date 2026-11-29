# Sizing a widget frame

Goal: the frame is exactly as tall as the widget's content: no gap, no inner scrollbar, no jumping.

## 1. Who measures

**The widget measures itself, inside its own frame, and tells the host. The host only applies the number.** This works across origins, because it is a `postMessage`, and the host never reaches into the frame.

```js
{ type: 'SYNC_HEIGHT', payload: { height } }
```

The manager finds the frame by `event.source === iframe.contentWindow`, never by a field in the message, and accepts only a finite number (see "Numbers" below).

## 2. What to measure

Measure the **body's own box**: `Math.ceil(document.body.getBoundingClientRect().height)`.

Never use `documentElement.scrollHeight` (or the root's `clientHeight`), nor `scrollHeight` of an element that fills the frame. Inside a frame they are never less than the frame's own height, so the measurement includes the thing you are setting. If you add a margin and write it back, the frame grows on every report; even without the margin, the frame can never shrink.

The page's `html` and `body` must have **automatic height**: no `height: 100%` or `min-height: 100vh`, or you have rebuilt the same loop. A widget with a "fill the screen" mode lets the host set the height explicitly and does not report one.

A widget that fills its frame by design (an app with panels that scroll inside it) has no content height to measure. It reports a number it knows from its own design (a count of rows at a font size, say) and says so in its documentation, or reports nothing and lets the host choose.

## 3. When to measure

Use a `ResizeObserver` on the body, and do the work in `requestAnimationFrame`, not inside the observer's callback (this avoids "ResizeObserver loop completed with undelivered notifications"). **No polling timers**: a timer has to guess when to stop, and a widget that grows after the timer gave up is clipped.

Skip changes under about 2 px and a send that repeats the last value. Do not use the window `resize` event: the host changes the frame's height, which fires it, and the widget then reacts to its own frame.

`reportHeight()` does all of this:

```ts
import { reportHeight } from 'lms-widget-manager';
const stop = reportHeight();          // the body, 2px threshold, to the parent window
// reportHeight({ element: wrapper, minChange: 4 })
```

For a widget that does not bundle the manager, it is about twenty lines (`src/widget-client/report-height.ts`).

## 4. Numbers, and what each is for

| Value | Purpose |
|---|---|
| **Least height** (default 40 px; `minHeight` option or `data-lms-min-height`) | Rejects a report of 0 (a frame in a hidden tab or collapsed block measures nothing, and obeying it makes the frame jump when it is shown again), and keeps one line of content from being clipped. It is not a design height. |
| **Initial height** (the host's choice) | What the frame shows before the widget's first report. It is not a minimum: the content's height replaces it. Remember the last height for a better first paint. |
| **Most height** (none for documents) | Only where content is not yours to control (a runaway user view). Beyond it, the content scrolls inside the frame. |

- **Use one least-height constant everywhere**: give the manager `minHeight`, and use the same number for the host's own initial height, a manual resize, and any loader. Do not give each loader its own floor.
- **A loader's floor must not exceed the widget's**, or a frame cannot shrink below its old value, and the loader's check is dead code.
- To change a value for one place, give that place its own named constant and write down why. Do not change the shared one.

## 5. When the host has to measure

Only possible for a **same-origin** frame, such as a `srcdoc` page you wrote.

- Make the page yours: `body { margin: 0 }` with the padding on an inner wrapper, so the body box is the whole content with no fudge number.
- Observe `frame.contentDocument.body` with a `ResizeObserver` created from the frame's own window (`frame.contentWindow.ResizeObserver`); an observer from the outer window on a nested document made Chromium log the loop error.
- Re-attach it on the frame's `load` event. Write the height only when it changed, and clamp it to the least height.

## 6. Rules to avoid the next bug

- Never feed a measurement that includes the box's own size back into the box.
- Prefer "content tells the host" to "host reaches in and measures".
- React to changes. Do not poll.
- Make every write idempotent: applying the same height twice changes nothing.
- Every change to sizing needs tests for: content shorter than the frame, and content that never loads (the frame must stay still, checked for several seconds); content that grows after load, then shrinks, and the frame follows both ways; and content that is tall, past any ceiling.

## 7. A related rule for Safari

Frame the **final address** (the folder `…/`), never one that redirects. On a cross-origin-isolated page (`COEP: require-corp`), Safari refuses a frame reached through a redirect, such as `…/index.html` sent to `…/`; Chrome follows it. Test it in real Safari: Playwright's WebKit did not reproduce it.

## In this package

- `WidgetController` applies `SYNC_HEIGHT` as in section 1 and 4: finite, at least `minHeight` (option or the container's `data-lms-min-height`, default 40), rounded up, written only when it changed. `onHeight(height)` is called for each applied height, so a host does not need a second listener.
- `reportHeight()` is the widget's side (section 3).
- A widget with its own reasons (a fixed layout, say) may report what it likes, as long as the number is finite and above the host's least.
