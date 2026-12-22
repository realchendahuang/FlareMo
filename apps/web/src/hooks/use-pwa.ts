import { useCallback, useEffect, useRef, useState } from "react";
import {
  activateWaitingServiceWorker,
  ensurePwaServiceWorkerRegistration,
  type PwaRegistrationLike,
  watchServiceWorkerUpdate,
} from "@/pwa";

export type PwaUpdateState = {
  updateAvailable: boolean;
  /** Activates the waiting worker and reloads once the new one controls the page. */
  applyUpdate: () => void;
};

/**
 * Detects a newer deployed worker and lets the user adopt it deliberately, so a
 * background update never reloads the page mid-edit. main.tsx owns registration;
 * this hook only observes the registration it produced.
 */
export function usePwaUpdate(): PwaUpdateState {
  const [registration, setRegistration] = useState<PwaRegistrationLike | null>(
    null,
  );
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const reloadingRef = useRef(false);

  useEffect(() => {
    const container = navigator.serviceWorker;
    // Absent in dev and non-secure contexts, where the worker is never registered.
    if (!container) return;

    let cancelled = false;

    void ensurePwaServiceWorkerRegistration()
      .then((registered) => {
        if (cancelled || !registered) return;
        setRegistration(registered);
      })
      .catch(() => undefined);

    // A controller appearing for the first time (or changing) means the active
    // worker was replaced. Reload only when the user asked for the update.
    const handleControllerChange = () => {
      if (reloadingRef.current) {
        window.location.reload();
      }
    };
    container.addEventListener("controllerchange", handleControllerChange);

    return () => {
      cancelled = true;
      container.removeEventListener("controllerchange", handleControllerChange);
    };
  }, []);

  useEffect(() => {
    if (!registration) return;
    const stop = watchServiceWorkerUpdate({
      registration,
      hasController: () => Boolean(navigator.serviceWorker?.controller),
      onUpdateAvailable: () => setUpdateAvailable(true),
    });
    return stop;
  }, [registration]);

  const applyUpdate = useCallback(() => {
    if (!registration) return;
    reloadingRef.current = true;
    if (!activateWaitingServiceWorker(registration)) {
      // No waiting worker (already activated): a plain reload is enough.
      window.location.reload();
    }
  }, [registration]);

  return { updateAvailable, applyUpdate };
}
