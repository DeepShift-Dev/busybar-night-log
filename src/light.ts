// Dims the whole bar while a night runs, and gives the bar its own brightness back.
//
// Apps may read and set the display brightness (`display/brightness` is on the firmware's list of what JS apps may
// call, 1.3.1 to 1.5.1). It is one value for both displays and the status lights, 0 to 100 or "auto", and the
// firmware saves it to flash on every change: so the app changes it twice a night, no more. 0 is the dimmest step,
// not off. The bar's own value is saved in the app's storage before the first change, so a crash or a restart
// cannot lose it: the next launch puts it back.
import { device } from "@shared/device";

const SAVED = "light";

export interface Light {
  /** Sets the bar to its dimmest step, after saving its own value. Does nothing when already dimmed. */
  dim(): void;
  /** Puts the bar's own value back, if the app changed it. Resolves when that is done. */
  restore(): Promise<void>;
}

function savedValue(): string | null {
  try {
    const value = localStorage.getItem(SAVED);
    return value === null || value === "" ? null : value;
  } catch {
    return null;
  }
}

export function createLight(report: (err: unknown) => void): Light {
  /** The changes, one after another: a restore asked for during a dim waits for it. */
  let chain: Promise<void> = Promise.resolve();
  /** Whether the bar is dimmed by the app now, as far as it knows: true after a crash left it dimmed. */
  let dimmed = savedValue() !== null;

  const run = (job: () => Promise<void>): Promise<void> => {
    chain = chain.then(job).catch(report);
    return chain;
  };

  return {
    dim(): void {
      if (dimmed) return;
      dimmed = true;
      void run(async () => {
        if (savedValue() === null) {
          const info = await device.DisplayBrightnessGet();
          localStorage.setItem(SAVED, typeof info.value === "string" && info.value !== "" ? info.value : "auto");
        }
        await device.DisplayBrightnessSet({ value: 0 });
      });
    },
    restore(): Promise<void> {
      if (!dimmed) return chain;
      dimmed = false;
      return run(async () => {
        const saved = savedValue();
        if (saved === null) return;
        const level = Number(saved);
        await device.DisplayBrightnessSet({ value: saved === "auto" || !Number.isFinite(level) ? "auto" : level });
        localStorage.setItem(SAVED, "");
      });
    },
  };
}
