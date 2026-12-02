// The app's one way to the displays. It keeps a single request in flight, sends only the elements that changed,
// takes away the ones a new frame no longer has, and sends a large frame in parts: one request with every element
// of both displays would need more memory than the app has.
//
// One request swaps the screen: the elements a frame no longer has go in the same draw as the new ones, moved off the
// display (x = OFF_X), so the bar never shows the old frame and the new one together, nor a moment of neither. They
// are cleared after; being off the display, the clear shows nothing. A frame too big for one request sends the front
// display's part first, so the front always changes in one request; the back display may complete a request later.
//
// A request can be refused. Firmware 1.5.1 answers 409 to every draw and clear of an app while a BUSY or custom timer
// runs (its timer screen then holds the displays). Nothing breaks: the newest frame is kept and sent again, after a
// clear and whole, every RETRY_MS until the bar takes it. Refusals are expected, so they are not reported. A refused
// clear of the elements moved off stops nothing: they stay off the display and are cleared with a later frame.
import type { DisplayClearParams, DisplayDrawParams } from "@busy-app/busy-lib";
import { createTimer } from "./timer.ts";

export type Element = NonNullable<DisplayDrawParams["elements"]>[number];

/** The two calls the screen makes: the app's device client (shared/device.ts), or a stand-in in the tests. */
export interface Displays {
  DisplayDraw(params: DisplayDrawParams): Promise<void>;
  DisplayClear(params?: DisplayClearParams): Promise<void>;
}

/** The most elements sent in one request. */
const MOST_AT_ONCE = 20;
/** How long a frame the bar did not take waits before it is sent again. */
export const RETRY_MS = 5000;
/** Where an element the frame no longer has waits for its clear: off the display. */
export const OFF_X = -1000;

/** Whether the bar refused a request because something of higher priority holds the displays. */
export function refused(err: unknown): boolean {
  if (err === null || typeof err !== "object") return false;
  const { status, message } = err as { status?: unknown; message?: unknown };
  return status === 409 || (typeof message === "string" && /low priority/i.test(message));
}

export interface Screen {
  /** Shows this frame. Frames asked for while one is being sent are skipped, except the newest. */
  show(frame: readonly Element[]): void;
  /** The bar may have cleared the displays (firmware 1.3.1, on a short Back): the next frame is sent whole. */
  reset(): void;
  /** Stops sending. */
  close(): void;
}

/** An element as last sent, and its JSON; an element moved off has no JSON, so drawing it again always sends it. */
interface Sent {
  readonly element: Element;
  readonly json: string;
}

const onFront = (element: Element): boolean => element.display === undefined || element.display === "front";

export function createScreen(app: string, displays: Displays, report: (err: unknown) => void): Screen {
  /** What the displays show, as far as the app knows, by element id: moved-off elements stay until cleared. */
  let shown = new Map<string, Sent>();
  let wanted: readonly Element[] | null = null;
  let busy = false;
  let closed = false;
  /** After a failed request: the displays are in an unknown state, so the next frame clears them first. */
  let clearFirst = false;
  /** After a reset: every element goes again, and what the frame no longer has is moved off again. */
  let whole = false;
  /** Goes up with every reset(): a request on its way when the displays were cleared may well fail. */
  let resets = 0;
  /** From a failed request until one goes through: a run of the same failure is reported once. */
  let failing = false;
  const retry = createTimer();

  /** Takes the moved-off elements away. A clear the bar refuses leaves them off the display, for a later frame. */
  async function clearGone(gone: readonly string[], began: number): Promise<void> {
    try {
      await displays.DisplayClear({ application_name: app, element_ids: gone.slice() });
      for (const id of gone) shown.delete(id);
    } catch (err) {
      // Overtaken by a reset: firmware 1.3.1 took them away already.
      if (began === resets && !failing && !refused(err)) report(err);
    }
  }

  async function send(frame: readonly Element[], began: number): Promise<void> {
    if (clearFirst) {
      await displays.DisplayClear({ application_name: app });
      shown = new Map();
      clearFirst = false;
    }
    const resend = whole;
    whole = false;
    const next = new Map<string, Sent>();
    const changed: Element[] = [];
    for (const element of frame) {
      const before = shown.get(element.id);
      // The same object as last time has not changed: no need to write it out to compare (the day's back display
      // is kept as one list of objects while the front replays the night).
      if (!resend && before !== undefined && before.element === element) {
        next.set(element.id, before);
        continue;
      }
      const json = JSON.stringify(element);
      next.set(element.id, { element, json });
      if (resend || before === undefined || before.json !== json) changed.push(element);
    }
    // What the frame no longer has: moved off the display in the same request, unless it is off already.
    const gone: string[] = [];
    const away: Element[] = [];
    shown.forEach((sent, id) => {
      if (next.has(id)) return;
      gone.push(id);
      if (sent.element.x === OFF_X && !resend) {
        next.set(id, sent);
        return;
      }
      const off = { ...sent.element, x: OFF_X } as Element;
      away.push(off);
      next.set(id, { element: off, json: "" });
    });
    // The front first, its old elements going in the same request as its new ones; then the back.
    const elements = [
      ...away.filter(onFront),
      ...changed.filter(onFront),
      ...away.filter((e) => !onFront(e)),
      ...changed.filter((e) => !onFront(e)),
    ];
    for (let at = 0; at < elements.length; at += MOST_AT_ONCE) {
      await displays.DisplayDraw({ application_name: app, priority: 50, elements: elements.slice(at, at + MOST_AT_ONCE) });
    }
    shown = next;
    if (gone.length > 0) await clearGone(gone, began);
  }

  async function pump(): Promise<void> {
    if (busy || retry.pending) return;
    busy = true;
    while (wanted !== null && !closed) {
      const frame = wanted;
      wanted = null;
      const began = resets;
      try {
        await send(frame, began);
        failing = false;
      } catch (err) {
        // The displays are in an unknown state now: the newest frame goes again, after a clear.
        clearFirst = true;
        if (wanted === null) wanted = frame;
        if (closed) break;
        // Overtaken by a reset: firmware 1.3.1 takes the app's elements away on Back, and changing one of them
        // again may be refused. Not worth a word, and the frame goes again at once.
        if (began !== resets) continue;
        if (!failing && !refused(err)) report(err);
        failing = true;
        retry.start(RETRY_MS, () => void pump());
        break;
      }
    }
    busy = false;
  }

  return {
    show(frame: readonly Element[]): void {
      wanted = frame;
      void pump();
    },
    reset(): void {
      whole = true;
      resets += 1;
    },
    close(): void {
      closed = true;
      retry.cancel();
    },
  };
}
