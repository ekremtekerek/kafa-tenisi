import { native, sys } from 'cc';

/**
 * Bridge to the native side:
 *   Android: native/engine/android/app/src/com/cocos/game/KtPlatform.java
 *   iOS:     native/engine/ios/KtPlatform.mm (same method names and events)
 * Calls go through native.reflection; results come back as window.ktNative(event, payload).
 */
const ANDROID_CLASS = 'com/cocos/game/KtPlatform';
const IOS_CLASS = 'KtPlatform';

type Listener = (payload: string) => void;
/** On iOS the arguments after the selector are the method's own (no signature string). */
const objc = (cls: string, sel: string, ...args: string[]): unknown =>
  (native.reflection.callStaticMethod as unknown as (...a: string[]) => unknown)(cls, sel, ...args);
const listeners = new Map<string, Listener[]>();

(globalThis as { ktNative?: (e: string, p: string) => void }).ktNative = (event: string, payload: string) => {
  for (const l of listeners.get(event) ?? []) l(payload);
};

export const isAndroid = (): boolean => sys.isNative && sys.os === sys.OS.ANDROID;
export const isIOS = (): boolean => sys.isNative && sys.os === sys.OS.IOS;
/** A phone build with the native bridge (ads, purchases, share, review). */
export const isMobileNative = (): boolean => isAndroid() || isIOS();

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

/** Static native call: () -> void or (String) -> void. Objective-C selectors take a ':' per argument. */
export function call(method: string, arg?: string): void {
  if (isAndroid()) {
    if (arg === undefined) native.reflection.callStaticMethod(ANDROID_CLASS, method, '()V');
    else native.reflection.callStaticMethod(ANDROID_CLASS, method, '(Ljava/lang/String;)V', arg);
  } else if (isIOS()) {
    if (arg === undefined) objc(IOS_CLASS, method);
    else objc(IOS_CLASS, `${method}:`, arg);
  }
}

export function callBool(method: string): boolean {
  if (isAndroid()) return !!native.reflection.callStaticMethod(ANDROID_CLASS, method, '()Z');
  if (isIOS()) return !!objc(IOS_CLASS, method);
  return false;
}
