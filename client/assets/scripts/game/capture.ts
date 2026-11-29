/**
 * Store-video capture switch. When true (only ever in a local capture build,
 * never committed as true): the local player is driven by a strong bot and the
 * touch buttons are hidden, so screen recordings show clean, lively rallies.
 */
export const CAPTURE = false;

/** Capture builds only: UI language for the recording ('' = the phone's language). */
export const CAPTURE_LOCALE: string = '';
