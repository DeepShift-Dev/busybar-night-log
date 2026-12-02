// The app's client for the BUSY Bar it runs on: the eight calls Night Log makes, under the device library's names.
//
// It stands in for the library's client (`new BusyBar()` from @busy-app/busy-lib), which loads all 52 of the bar's API
// calls and a general request layer: code held in memory the whole time the app runs, and Night Log runs all night.
// Without it the app asks the bar for less memory (see heap_size_kib in src/appmeta/manifest.json, and the README).
// The requests are the ones the library sends: POST and DELETE /api/display/draw, GET /api/apps/settings, POST and
// DELETE /api/audio/play, GET and POST /api/display/brightness (the value in the query, as the library sends it), and
// GET /api/time.
// The library also asks the bar for its API version first and sends it back in an X-API-Sem-Ver header; the bar takes
// requests without that header.
//
// The library's types still describe the requests, so the elements are checked as before. No timeout is set here:
// the runtime's fetch gives up by itself after 5 seconds without an answer.
import type {
  AppSettingsDocument,
  AppsSettingsGetParams,
  AudioPlayParams,
  DisplayBrightnessInfo,
  DisplayBrightnessParams,
  DisplayClearParams,
  DisplayDrawParams,
} from "@busy-app/busy-lib";

/** The bar's HTTP API: the bar the app runs on, unless the app was built for another (`busy-cli build --addr`). */
const API = `${/^https?:\/\//i.test(__BUSY_ADDR__) ? "" : "http://"}${__BUSY_ADDR__.trim().replace(/\/+$/, "")}/api`;

/** What the bar said was wrong, from an answer like {"error":"..."}; null when it said nothing readable. */
function complaint(text: string): string | null {
  try {
    const said: unknown = JSON.parse(text);
    if (said !== null && typeof said === "object") {
      const { error, message } = said as { error?: unknown; message?: unknown };
      if (typeof error === "string") return error;
      if (typeof message === "string") return message;
    }
    return null;
  } catch {
    return text === "" ? null : text;
  }
}

/**
 * Sends one request and gives the answer's text. An answer other than 2xx is thrown as an Error with the bar's words
 * and the answer's `status` (409: something of higher priority holds the displays, as a running BUSY timer does).
 */
async function send(method: "GET" | "POST" | "DELETE", path: string, body?: object): Promise<string> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(`${API}${path}`, init);
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(complaint(text) ?? `HTTP ${res.status}`), { status: res.status });
  return text;
}

export const device = {
  /** Draws elements (an element drawn again under its id replaces it). Priority 50 unless given, as in the library. */
  async DisplayDraw(params: DisplayDrawParams): Promise<void> {
    await send("POST", "/display/draw", { ...params, priority: params.priority ?? 50 });
  },

  /** Takes away the app's elements: the ones named, or all of them. */
  async DisplayClear(params: DisplayClearParams = {}): Promise<void> {
    await send("DELETE", "/display/draw", params);
  },

  /** The app's settings: every field's saved value, or its default while nothing is saved. */
  async AppsSettingsGet(params: AppsSettingsGetParams): Promise<AppSettingsDocument> {
    return JSON.parse(await send("GET", `/apps/settings?app_id=${encodeURIComponent(params.app_id)}`)) as AppSettingsDocument;
  },

  /** Plays a sound from the app's package, such as "sounds/tap.snd". */
  async AudioPlay(params: AudioPlayParams): Promise<void> {
    await send("POST", "/audio/play", params);
  },

  /** Stops the sound that plays. The bar refuses this when nothing plays. */
  async AudioStop(): Promise<void> {
    await send("DELETE", "/audio/play");
  },

  /** The displays' brightness: "0" to "100", or "auto". */
  async DisplayBrightnessGet(): Promise<DisplayBrightnessInfo> {
    return JSON.parse(await send("GET", "/display/brightness")) as DisplayBrightnessInfo;
  },

  /** The bar's own time, with its time zone offset: {"timestamp": "2026-11-01T01:15:10-08:00"}. */
  async TimeGet(): Promise<{ timestamp?: unknown }> {
    return JSON.parse(await send("GET", "/time")) as { timestamp?: unknown };
  },

  /** Sets the displays' brightness: 0 to 100, or "auto". */
  async DisplayBrightnessSet(params: DisplayBrightnessParams): Promise<void> {
    const { value } = params;
    if (typeof value === "number" && (value < 0 || value > 100)) throw new Error("Brightness value must be between 0 and 100 or 'auto'");
    await send("POST", `/display/brightness?value=${typeof value === "number" ? String(Math.round(value)) : "auto"}`);
  },
};
