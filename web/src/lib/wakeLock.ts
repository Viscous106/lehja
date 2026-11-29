import { useEffect } from "react";

/** Keeps the screen on while `active`. The browser drops the lock whenever the
 *  tab is hidden, so it is asked for again when the page comes back. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wl = "wakeLock" in navigator ? navigator.wakeLock : null;
    if (!active || !wl) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const take = () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      wl.request("screen").then(
        (l) => {
          if (cancelled) void l.release();
          else lock = l;
        },
        () => undefined, // low battery mode or not allowed: the app still works, the screen may dim
      );
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", take);
      if (lock && !lock.released) void lock.release();
    };
  }, [active]);
}
