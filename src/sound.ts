// The app's sounds, made by tools/make_sounds.py. Off unless "Tap sound" is on: the night is silent.
import { device } from "@shared/device";

/** tap: a wake-up logged; undo: one taken back; morning: good morning; edge: a turn past the first or last page. */
export type Sound = "tap" | "undo" | "morning" | "edge";

/** How long each sound lasts, in ms: the lengths tools/make_sounds.py prints. */
const LASTS: Record<Sound, number> = { tap: 90, undo: 160, morning: 900, edge: 100 };

export interface Player {
  play(sound: Sound): void;
  /** Stops the sound, if one is still playing. */
  stop(): void;
}

export function createPlayer(app: string, enabled: () => boolean, report: (err: unknown) => void): Player {
  /** When the sound that plays now ends, in ms since 1970. */
  let until = 0;
  return {
    play(sound: Sound): void {
      if (!enabled()) return;
      until = Date.now() + LASTS[sound];
      void device.AudioPlay({ application_name: app, path: `sounds/${sound}.snd` }).catch(report);
    },
    stop(): void {
      // The BUSY Bar refuses a stop when no sound plays: ask only while one does.
      if (Date.now() >= until - 80) return;
      until = 0;
      void device.AudioStop().catch(() => undefined);
    },
  };
}
