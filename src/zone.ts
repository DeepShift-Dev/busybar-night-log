// The bar's time zone offset now, in minutes as getTimezoneOffset gives them (480 for UTC-8).
//
// The app's own Date may keep one offset all year: in the emulator it stays at UTC-8 through the night the
// clocks go back, while the bar's own clock moves to the new time. The bar's /api/time carries the true offset
// ("2026-11-01T01:15:10-08:00"), so the app reads it there now and then, and Date's offset is only the fallback.
import { device } from "@shared/device";
import { offsetFromStamp } from "./clock.ts";

let known: number | null = null;


export function offsetNow(): number {
  return known ?? new Date().getTimezoneOffset();
}

/** Asks the bar for its offset; resolves to whether it changed. A failure keeps what was known. */
export async function readOffset(): Promise<boolean> {
  const before = offsetNow();
  try {
    const body = await device.TimeGet();
    const offset = typeof body.timestamp === "string" ? offsetFromStamp(body.timestamp) : null;
    if (offset !== null) known = offset;
  } catch {
    return false;
  }
  return offsetNow() !== before;
}
