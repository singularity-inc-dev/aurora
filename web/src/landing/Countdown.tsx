
import { useEffect, useMemo, useState } from "react";
import { getTimeLeft, pad2, parseLaunchAt } from "./countdown";
import { COUNTDOWN_TARGET } from "../config";
import { LAUNCH_LABEL } from "./site";
import { TryDemo } from "./TryDemo";

const UNITS = [
  { key: "days", label: "Days" },
  { key: "hours", label: "Hours" },
  { key: "minutes", label: "Minutes" },
  { key: "seconds", label: "Seconds" },
] as const;

const DIGIT_SIZE = "text-[clamp(2.25rem,9vw,4.75rem)]";

export function Countdown() {
  const target = useMemo(() => parseLaunchAt(COUNTDOWN_TARGET), []);
  // null on the server and on the first client render, so markup matches and hydration is safe.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (getTimeLeft(target, t).done) return;
      timer = setTimeout(tick, 1000 - (t % 1000) + 8);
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
  }, [target]);

  const left = now === null ? null : getTimeLeft(target, now);

  if (left?.done) {
    return (
      <div>
        <div className="flex items-center gap-3" role="status">
          <span className="h-2.5 w-2.5 rounded-full bg-aurora-green" aria-hidden />
          <p className="text-[clamp(1.75rem,5vw,3rem)] font-extralight tracking-tight">Pilots are open</p>
        </div>
        <TryDemo className="lp-btn lp-btn-primary mt-5" />
      </div>
    );
  }

  return (
    <div>
      <p className="lp-label mb-3">{LAUNCH_LABEL}</p>
      <div
        role="timer"
        aria-label={left ? `${LAUNCH_LABEL} in ${left.days} days, ${left.hours} hours, ${left.minutes} minutes` : LAUNCH_LABEL}
        className="grid w-fit grid-flow-col gap-x-[clamp(1rem,3.6vw,2.25rem)]"
      >
        {UNITS.map(({ key, label }) => (
          <div key={key}>
            <div className={`${DIGIT_SIZE} lp-digit`} aria-hidden={left ? undefined : true}>
              {left ? (
                <span key={left[key]} className="lp-digit lp-digit-tick">
                  {key === "days" ? left.days : pad2(left[key])}
                </span>
              ) : (
                <span className="lp-digit-skeleton lp-skeleton-pulse" />
              )}
            </div>
            <p className="lp-label mt-2 !text-[0.6875rem] !tracking-[0.1em]">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
