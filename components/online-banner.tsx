"use client";

import { useSyncExternalStore } from "react";
import { OfflineBanner } from "@/components/ui";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Shows the offline banner only while the phone has no network. */
export function OnlineBanner({ pending = 0 }: { pending?: number }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return online ? null : <OfflineBanner count={pending} />;
}
