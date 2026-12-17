import type { AnchorHTMLAttributes, MouseEvent } from "react";

/**
 * The app routes on the URL hash (#/cockpit), so a plain "#how" link would leave the landing page.
 * These links scroll to a section instead, and never touch the hash.
 */
let pending: string | null = null;

export function isHomeHash() {
  return location.hash === "" || location.hash === "#" || location.hash === "#/";
}

function scrollTo(id: string, behavior: ScrollBehavior = "auto") {
  if (id === "top") window.scrollTo({ top: 0, behavior });
  else document.getElementById(id)?.scrollIntoView({ behavior });
}

/** Called once the landing page has mounted: finishes a jump that started on another landing page (Privacy). */
export function runPendingJump() {
  if (!pending) return;
  const id = pending;
  pending = null;
  // The page was only just built: jump at once, after the first layout, so nothing interrupts the scroll.
  requestAnimationFrame(() => scrollTo(id, "instant"));
}

export function Jump({ to, onClick, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (isHomeHash()) scrollTo(to);
    else {
      pending = to;
      location.hash = "#/";
    }
  };
  return <a href="#/" onClick={go} {...rest} />;
}
