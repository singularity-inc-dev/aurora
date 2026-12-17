
import { Component, useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Logo } from "./Logo";
import type { SceneProps } from "./scene/HeroScene";

type Support = "unknown" | "yes" | "no";

class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * A sticky, full-viewport layer behind the hero, problem and how-it-works sections.
 * Server HTML is a CSS aurora. The WebGL scene loads after first paint and fades in over it.
 * Without WebGL the CSS aurora stays and the SVG logo is shown.
 */
export function StageBackdrop() {
  const reducedMotion = useReducedMotion();
  const [support, setSupport] = useState<Support>("unknown");
  const [Scene, setScene] = useState<ComponentType<SceneProps> | null>(null);
  const [ready, setReady] = useState(false);
  const [fallbackGone, setFallbackGone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = () => {
      if (cancelled) return;
      import("./scene/HeroScene")
        .then((m) => {
          if (cancelled) return;
          setSupport("yes");
          setScene(() => m.default);
        })
        .catch(() => !cancelled && setSupport("no"));
    };

    // Start as soon as the first frame has been painted. The CSS aurora covers the short time the scene needs.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(load, 0);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);

  // Once the canvas has faded in, remove the CSS aurora so it stops animating underneath.
  useEffect(() => {
    if (!ready) {
      setFallbackGone(false);
      return;
    }
    const id = setTimeout(() => setFallbackGone(true), 700);
    return () => clearTimeout(id);
  }, [ready]);

  const onReady = useCallback(() => setReady(true), []);
  const onLost = useCallback(() => setReady(false), []);
  const onFail = useCallback(() => {
    setSupport("no");
    setReady(false);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
      <div className="sticky top-0 h-[100vh] h-[100svh] w-full overflow-hidden">
      {!fallbackGone && (
        <div className={`lp-aurora-fallback transition-opacity duration-500 ${ready ? "opacity-0" : "opacity-100"}`} />
      )}
      {support === "no" && (
        <div className="absolute right-[7%] top-[16%] opacity-30 lg:right-[12%] lg:top-1/2 lg:-translate-y-1/2 lg:opacity-100">
          <Logo className="h-40 w-auto lg:h-[44svh]" />
        </div>
      )}
      {Scene && support === "yes" && (
        <div className={`absolute inset-0 transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}>
          <Boundary onError={onFail}>
            <Scene reducedMotion={reducedMotion} onReady={onReady} onContextLost={onLost} onContextRestored={onReady} />
          </Boundary>
        </div>
      )}
      </div>
    </div>
  );
}
