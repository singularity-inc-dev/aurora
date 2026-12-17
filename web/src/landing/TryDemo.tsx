import { useState } from "react";
import { enterDemo } from "../demo";
import { COUNTDOWN_TARGET } from "../config";
import { getTimeLeft, parseLaunchAt } from "./countdown";

/** Before the launch date: enters the labelled demo team. After it: a plain link into the app. */
export function TryDemo({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const live = getTimeLeft(parseLaunchAt(COUNTDOWN_TARGET), Date.now()).done;
  if (live) {
    return (
      <a className={className} href="#/cockpit">
        Open app
      </a>
    );
  }
  const go = async () => {
    if (busy) return;
    setBusy(true);
    await enterDemo("Tom");
    setBusy(false);
    location.hash = "#/cockpit";
  };
  return (
    <button type="button" className={className} onClick={go} disabled={busy}>
      {busy ? "Opening…" : "Try the demo"}
    </button>
  );
}
