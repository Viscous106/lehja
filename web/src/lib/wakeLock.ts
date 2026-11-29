import { useEffect } from "react";

/** Keeps the screen on while `active`. The browser drops the lock whenever the
 *  tab is hidden, so it is asked for again when the page comes back. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wl = "wakeLock" in navigator ? navigator.wakeLock : null;
    if (!active || !wl) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    let pending = false;
    const take = () => {
      if (pending || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      pending = true;
      wl.request("screen").then(
        (l) => {
          pending = false;
          if (cancelled) void l.release();
          else lock = l;
        },
        () => {
          pending = false; // low battery mode or not allowed: the app still works, the screen may dim
        },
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
