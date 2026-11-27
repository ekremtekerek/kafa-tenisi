import { native, sys } from 'cc';

/**
 * Bridge to the Android side (native/engine/android/app/src/com/cocos/game/KtPlatform.java).
 * Calls go through native.reflection; results come back as window.ktNative(event, payload).
 */
const CLASS = 'com/cocos/game/KtPlatform';

type Listener = (payload: string) => void;
const listeners = new Map<string, Listener[]>();

(globalThis as { ktNative?: (e: string, p: string) => void }).ktNative = (event: string, payload: string) => {
  for (const l of listeners.get(event) ?? []) l(payload);
};

export const isAndroid = (): boolean => sys.isNative && sys.os === sys.OS.ANDROID;

export function on(event: string, l: Listener): void {
  const list = listeners.get(event) ?? [];
  list.push(l);
  listeners.set(event, list);
}

/** Resolves with the payload of the next `event`. */
export function once(event: string): Promise<string> {
  return new Promise((resolve) => {
    const l: Listener = (p) => {
      const list = listeners.get(event) ?? [];
      listeners.set(
        event,
        list.filter((x) => x !== l),
      );
      resolve(p);
    };
    on(event, l);
  });
}

/** Static Java call: () -> void or (String) -> void, or ()Z for booleans. */
export function call(method: string, arg?: string): void {
  if (!isAndroid()) return;
  if (arg === undefined) native.reflection.callStaticMethod(CLASS, method, '()V');
  else native.reflection.callStaticMethod(CLASS, method, '(Ljava/lang/String;)V', arg);
}

export function callBool(method: string): boolean {
  if (!isAndroid()) return false;
  return !!native.reflection.callStaticMethod(CLASS, method, '()Z');
}
