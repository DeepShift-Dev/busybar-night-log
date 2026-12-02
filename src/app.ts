// What the night and the morning share with the app that runs them.
import type { Config } from "./config.ts";
import type { Input } from "./input.ts";
import type { Night } from "./nights.ts";
import type { Player } from "./sound.ts";

export interface App {
  /** The log, oldest first. */
  readonly nights: Night[];
  readonly input: Input;
  readonly player: Player;
  config(): Config;
  /** Saves the log, noting that the running night was seen now. */
  save(): void;
  /** Goes up with every save and change of the settings: the day's pages are worked out again then. */
  version(): number;
  draw(): void;
  /** Writes an error to the bar's log. */
  report(err: unknown): void;
}
