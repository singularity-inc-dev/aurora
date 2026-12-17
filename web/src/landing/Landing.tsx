import { useEffect } from "react";
import type { MouseEvent } from "react";
import { Footer } from "./Footer";
import Home from "./Home";
import Privacy from "./Privacy";
import { Nav } from "./Nav";
import { runPendingJump } from "./jump";
import "./landing.css";

export const LANDING_TITLE = "Aurora — your team's agents work the night shift";

/** The public front page (/) and its privacy page (#/privacy). All of its CSS is scoped to .lp, so the app screens are untouched. */
export default function Landing({ page = "home" }: { page?: "home" | "privacy" }) {
  // Landing mode: the page scrolls like a normal web page (the app itself is a fixed one-screen layout).
  useEffect(() => {
    document.documentElement.classList.add("lp-mode");
    return () => document.documentElement.classList.remove("lp-mode");
  }, []);
  useEffect(() => {
    runPendingJump();
  }, [page]);

  const skip = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const main = document.getElementById("main");
    main?.setAttribute("tabindex", "-1");
    main?.focus();
  };

  return (
    <div className="lp">
      <a href="#/" onClick={skip} className="lp-skip">
        Skip to content
      </a>
      <Nav />
      {page === "privacy" ? <Privacy /> : <Home />}
      <Footer />
    </div>
  );
}
