import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scrollState } from "../scroll-state";

/** Wires page sections to the particle state. Returns a cleanup function. */
export function setupScroll(): () => void {
  gsap.registerPlugin(ScrollTrigger);
  const main = document.getElementById("main");
  const steps = Array.from(document.querySelectorAll<HTMLElement>(".lp-step"));
  const triggers: ScrollTrigger[] = [];

  const activate = (n: number) => {
    scrollState.step = n;
    steps.forEach((el, idx) => {
      el.dataset.active = String(idx + 1 === n);
    });
  };

  main?.setAttribute("data-steps", "live");

  // Derive the state straight from layout. Runs on setup, after every refresh and when scrolling settles,
  // so a reload or resize mid-page, or a long jump, always lands on the right step.
  const hero = document.getElementById("hero");
  const sync = () => {
    const vh = window.innerHeight;
    let n = 0;
    steps.forEach((el, i) => {
      if (el.getBoundingClientRect().top <= vh * 0.58) n = i + 1;
    });
    activate(n);
    if (hero) {
      const r = hero.getBoundingClientRect();
      scrollState.hero = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh * 0.35)));
    }
  };

  triggers.push(
    ScrollTrigger.create({
      trigger: "#hero",
      start: "top top",
      end: "bottom 35%",
      onUpdate: (self) => {
        scrollState.hero = self.progress;
      },
      onRefresh: (self) => {
        scrollState.hero = self.progress;
      },
    }),
  );

  steps.forEach((el, idx) => {
    triggers.push(
      ScrollTrigger.create({
        trigger: el,
        start: "top 58%",
        end: "bottom 58%",
        onEnter: () => activate(idx + 1),
        onEnterBack: () => activate(idx + 1),
        onLeaveBack: () => activate(idx),
      }),
    );
  });

  ScrollTrigger.addEventListener("refresh", sync);
  ScrollTrigger.addEventListener("scrollEnd", sync);
  ScrollTrigger.refresh();
  sync();

  return () => {
    ScrollTrigger.removeEventListener("refresh", sync);
    ScrollTrigger.removeEventListener("scrollEnd", sync);
    triggers.forEach((t) => t.kill());
    main?.removeAttribute("data-steps");
    steps.forEach((el) => {
      el.dataset.active = "false";
    });
    scrollState.hero = 0;
    scrollState.step = 0;
  };
}
