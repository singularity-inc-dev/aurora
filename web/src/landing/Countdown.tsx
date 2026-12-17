import { useEffect, useState } from "react";
import { getTimeLeft, pad2, parseLaunchAt } from "./countdown";
import { COUNTDOWN_TARGET } from "../config";
import { LAUNCH_LABEL } from "./site";
import { BetaLink } from "./BetaLink";

const UNITS = [
  { key: "days", label: "Days" },
  { key: "hours", label: "Hours" },
  { key: "minutes", label: "Minutes" },
  { key: "seconds", label: "Seconds" },
] as const;

const DIGIT_SIZE = "text-[clamp(2.25rem,9vw,4.75rem)]";
/** The one launch moment, read once from the constant in config.ts. Nothing in the URL, the query string or storage can change it. */
const TARGET = parseLaunchAt(COUNTDOWN_TARGET);

/**
 * Owns its own state. It never touches the URL or hash, the router, scrolling or the network, and its re-render never reaches
 * the rest of the page. The time left is always worked out from the clock (never by counting a number down), and the first
 * paint already shows the right time.
 */
export function Countdown() {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (getTimeLeft(TARGET, t).done) return; // stays at zero
      timer = setTimeout(tick, 1000 - (t % 1000) + 8); // next second boundary
    };
    tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const left = getTimeLeft(TARGET, now);

  if (left.done) {
    return (
      <div>
        <div className="flex items-center gap-3" role="status">
          <span className="h-2.5 w-2.5 rounded-full bg-aurora-green" aria-hidden />
          <p className="text-[clamp(1.75rem,5vw,3rem)] font-extralight tracking-tight">Pilots are open</p>
        </div>
        <BetaLink className="lp-btn lp-btn-primary mt-5" />
      </div>
    );
  }

  return (
    <div>
      <p className="lp-label mb-3">{LAUNCH_LABEL}</p>
      <div
        role="timer"
        aria-label={`${LAUNCH_LABEL} in ${left.days} days, ${left.hours} hours, ${left.minutes} minutes`}
        className="grid w-fit grid-flow-col gap-x-[clamp(1rem,3.6vw,2.25rem)]"
      >
        {UNITS.map(({ key, label }) => (
          <div key={key}>
            <div className={`${DIGIT_SIZE} lp-digit`}>
              <span key={left[key]} className="lp-digit lp-digit-tick">
                {key === "days" ? left.days : pad2(left[key])}
              </span>
            </div>
            <p className="lp-label mt-2 !text-[0.6875rem] !tracking-[0.1em]">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
