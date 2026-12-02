// The screen against a stand-in bar, outside the BUSY Bar:   node --test tools/screen.test.ts
//
// Firmware 1.5.1 answers 409 to every draw and clear of an app while a BUSY or custom timer runs ("Not drawn due to
// low priority", "not cleared due to low priority"). The emulator has only 1.4.1 and 1.3.1, so the refusal is
// played here by a stand-in: the screen must not report it, must not get stuck, and must leave the displays showing
// the newest frame, whole, once the timer ends.
//
// One request swaps the screen (Nov 29): what a frame no longer has is moved off the display (x OFF_X) in the same
// draw as the new elements, and cleared only after, so the bar never shows the old and the new frame together.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createScreen, refused, OFF_X, RETRY_MS, type Displays, type Element } from "../src/screen.ts";

/** A stand-in bar: what it shows, by element id, and every request it was sent (an element moved off as "id@off"). */
function standIn() {
  const shown = new Map<string, string>();
  const calls: string[] = [];
  let timer = false;
  let refuseClears = false;
  const no = (words: string): Error => Object.assign(new Error(words), { status: 409 });
  const displays: Displays = {
    async DisplayDraw(params) {
      calls.push(`draw ${(params.elements ?? []).map((e) => (e.x === OFF_X ? `${e.id}@off` : e.id)).join(",")}`);
      if (timer) throw no("Not drawn due to low priority");
      for (const element of params.elements ?? []) shown.set(element.id, JSON.stringify(element));
    },
    async DisplayClear(params) {
      calls.push(params?.element_ids ? `clear ${params.element_ids.join(",")}` : "clear all");
      if (timer || refuseClears) throw no("not cleared due to low priority");
      if (params?.element_ids) for (const id of params.element_ids) shown.delete(id);
      else shown.clear();
    },
  };
  return {
    displays,
    shown,
    calls,
    set timer(on: boolean) {
      timer = on;
    },
    set refuseClears(on: boolean) {
      refuseClears = on;
    },
    /** The elements on the display: those not moved off. */
    visible(): string[] {
      return [...shown.entries()].filter(([, json]) => (JSON.parse(json) as Element).x !== OFF_X).map(([id]) => id).sort();
    },
  };
}

const rect = (id: string, x: number): Element => ({
  id,
  type: "rectangle",
  x,
  y: 0,
  width: 1,
  height: 1,
  fill: "solid",
  fill_colors: ["#FFFFFFFF"],
  border_width: 0,
  align: "top_left",
});

/** Lets the screen's awaited requests run to their end. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

test("a refusal is told apart from other failures", () => {
  assert.equal(refused(Object.assign(new Error("not cleared due to low priority"), { status: 409 })), true);
  assert.equal(refused(new Error("Not drawn due to low priority")), true);
  assert.equal(refused(new Error("Elements number limit exceeded")), false);
  assert.equal(refused("409"), false);
});

test("only what changed is sent, and one request swaps the screen: the old moved off, cleared after", async () => {
  const bar = standIn();
  const reports: unknown[] = [];
  const screen = createScreen("app", bar.displays, (err) => reports.push(err));
  screen.show([rect("a", 0), rect("b", 1)]);
  await settle();
  screen.show([rect("a", 0), rect("c", 2)]);
  await settle();
  // No clear before the draw: "b" goes off the display in the very request that brings "c", and is cleared after.
  assert.deepEqual(bar.calls, ["draw a,b", "draw b@off,c", "clear b"]);
  assert.deepEqual([...bar.shown.keys()].sort(), ["a", "c"]);
  assert.deepEqual(reports, []);
});

test("after the swap's draw, the bar shows the new frame alone", async () => {
  const bar = standIn();
  bar.refuseClears = true;
  const screen = createScreen("app", bar.displays, () => {});
  screen.show([rect("a", 0), rect("b", 1), rect("c", 2)]);
  await settle();
  screen.show([rect("a", 0), rect("d", 3)]);
  await settle();
  // Even with the clear refused, nothing of the old frame is left on the display.
  assert.deepEqual(bar.visible(), ["a", "d"]);
});

test("a refused clear of the moved-off elements is not reported, and they are cleared with a later frame", async () => {
  const bar = standIn();
  const reports: unknown[] = [];
  const screen = createScreen("app", bar.displays, (err) => reports.push(err));
  screen.show([rect("a", 0), rect("b", 1)]);
  await settle();
  bar.refuseClears = true;
  screen.show([rect("a", 0)]);
  await settle();
  assert.deepEqual(bar.calls.slice(-2), ["draw b@off", "clear b"]);
  bar.refuseClears = false;
  screen.show([rect("a", 1)]);
  await settle();
  // "b" is off already: it is not drawn again, only cleared.
  assert.deepEqual(bar.calls.slice(-2), ["draw a", "clear b"]);
  assert.deepEqual([...bar.shown.keys()], ["a"]);
  assert.deepEqual(reports, []);
});

test("a frame too big for one request swaps the front display in its first request", async () => {
  const bar = standIn();
  const screen = createScreen("app", bar.displays, () => {});
  const back = (id: string): Element => ({ ...rect(id, 0), display: "back" });
  const oldBack = Array.from({ length: 25 }, (_, i) => back(`o${i}`));
  screen.show([rect("f1", 0), ...oldBack]);
  await settle();
  const before = bar.calls.length;
  screen.show([rect("f2", 0), back("n0")]);
  await settle();
  const requests = bar.calls.slice(before);
  // The front's old element and its new one lead the first request; the back's 25 moved-off elements follow.
  assert.ok(requests[0].startsWith("draw f1@off,f2,o0@off"), requests[0]);
  assert.equal(requests.filter((call) => call.startsWith("draw")).length, 2);
  assert.ok(requests.at(-1)?.startsWith("clear f1,o0"));
  assert.deepEqual([...bar.shown.keys()].sort(), ["f2", "n0"]);
});

test("after a reset the next frame goes whole, with no clear first", async () => {
  const bar = standIn();
  const screen = createScreen("app", bar.displays, () => {});
  screen.show([rect("a", 0), rect("b", 1)]);
  await settle();
  // Firmware 1.3.1 clears the app's elements on a short Back.
  bar.shown.clear();
  screen.reset();
  screen.show([rect("a", 0), rect("c", 2)]);
  await settle();
  assert.deepEqual(bar.calls.slice(-2), ["draw b@off,a,c", "clear b"]);
  assert.deepEqual([...bar.shown.keys()].sort(), ["a", "c"]);
});

test("while a timer holds the displays, frames wait unreported and go whole when it ends", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const bar = standIn();
    const reports: unknown[] = [];
    const screen = createScreen("app", bar.displays, (err) => reports.push(err));
    screen.show([rect("a", 0), rect("b", 1)]);
    await settle();

    // A timer starts: the next frame's draw ("b" moved off, "c" new) is refused.
    bar.timer = true;
    screen.show([rect("a", 0), rect("c", 2)]);
    await settle();
    assert.equal(bar.calls.at(-1), "draw b@off,c");
    // Newer frames wait for the retry instead of hammering the bar.
    screen.show([rect("a", 5), rect("d", 3)]);
    await settle();
    assert.equal(bar.calls.at(-1), "draw b@off,c");

    // Still held at the retry: refused again, quietly.
    mock.timers.tick(RETRY_MS);
    await settle();
    assert.equal(bar.calls.at(-1), "clear all");

    // The timer ends: at the next retry the displays are cleared and the newest frame is sent whole.
    bar.timer = false;
    const before = bar.calls.length;
    mock.timers.tick(RETRY_MS);
    await settle();
    assert.deepEqual(bar.calls.slice(before), ["clear all", "draw a,d"]);
    assert.deepEqual([...bar.shown.keys()].sort(), ["a", "d"]);
    assert.equal(bar.shown.get("a"), JSON.stringify(rect("a", 5)));
    assert.deepEqual(reports, [], "a refusal is expected, not an error");

    // And it carries on as before.
    screen.show([rect("a", 5)]);
    await settle();
    assert.deepEqual(bar.calls.slice(-2), ["draw d@off", "clear d"]);
    screen.close();
  } finally {
    mock.timers.reset();
  }
});

test("any other failure is reported once, and the frame still goes when the bar takes it", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let broken = true;
    const shown: string[] = [];
    const reports: unknown[] = [];
    const displays: Displays = {
      async DisplayDraw(params) {
        if (broken) throw new Error("HTTP 500");
        shown.push(...(params.elements ?? []).map((e) => e.id));
      },
      async DisplayClear() {
        if (broken) throw new Error("HTTP 500");
      },
    };
    const screen = createScreen("app", displays, (err) => reports.push(err));
    screen.show([rect("a", 0)]);
    await settle();
    mock.timers.tick(RETRY_MS);
    await settle();
    assert.equal(reports.length, 1);
    broken = false;
    mock.timers.tick(RETRY_MS);
    await settle();
    assert.deepEqual(shown, ["a"]);
    screen.close();
  } finally {
    mock.timers.reset();
  }
});

test("closing stops a pending retry", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const bar = standIn();
    const screen = createScreen("app", bar.displays, () => {});
    bar.timer = true;
    screen.show([rect("a", 0)]);
    await settle();
    const sent = bar.calls.length;
    screen.close();
    mock.timers.tick(RETRY_MS * 3);
    await settle();
    assert.equal(bar.calls.length, sent);
  } finally {
    mock.timers.reset();
  }
});
