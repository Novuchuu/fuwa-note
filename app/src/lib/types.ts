/*
 * What Fuwa Note keeps. One flat list of lines; each belongs to a day ("2026-11-25", the device's local date
 * when it was written). A day's page is its lines in order. Nothing else is saved but the light/dark choice.
 *
 * Every line carries `ed`, when it last changed (ms). Sync keeps the newest version of each line, so lines are
 * never removed outright: a deleted line stays as a small `gone` marker, so the deletion reaches other devices.
 */

/** A photo or video on a line. The file itself is stored under `key` in the app's mine folder. */
export interface Media {
  /** Media key of the file: "nte:" + id. */
  key: string;
  /** "image/jpeg", "video/mp4", ... */
  kind: string;
  /** Videos: the media key of a still picture from it, shown until it plays. "" when there is none. */
  poster: string;
  /** Size in pixels (0 when unknown), and length in seconds for videos. */
  w: number;
  h: number;
  dur: number;
  /** Added on an empty line: shown full width. Added on a line with words: a small square at its end. */
  big: boolean;
}

export interface Line {
  id: string;
  /** Local date it belongs to, "YYYY-MM-DD". */
  day: string;
  /** Position on its day's page: lines are shown by `o`, then by id. */
  o: number;
  /** The words (plain text, one line). */
  x: string;
  m: Media[];
  /** Last change, ms since 1970. */
  ed: number;
  /** Pinned: shown on the Pinned page too (swipe left from a day). */
  pin?: true;
  /** Deleted (kept so the deletion syncs). */
  gone?: true;
}

export type Look = 'auto' | 'light' | 'dark';

export interface AppState {
  v: 1;
  lines: Line[];
  /** Light or dark: 'auto' follows the device. Kept on each device; never synced. */
  look: Look;
  /** The newest "What's new" seen on this device ('' before any). Never synced. */
  news: string;
  /** A newer version elsewhere answered "Later" (shown again for an even newer one), and an older one
   *  elsewhere answered "OK" ("name|version"). This device's own; never synced. */
  updLater: string;
  oldOk: string;
}
