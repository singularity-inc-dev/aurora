import Brand from "../components/Brand";
import { Jump } from "./jump";

const LINKS = [
  { id: "how", label: "How it works" },
  { id: "trust", label: "Trust" },
  { id: "faq", label: "FAQ" },
];

export function Nav() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3">
      <nav
        aria-label="Primary"
        className="pointer-events-auto flex items-center gap-1 rounded-full border border-paper/10 bg-ink/90 py-1.5 pl-4 pr-1.5"
      >
        <span className="mr-1 pr-2">
          <Brand size={22} pillHref="#/cockpit" home={(inner) => <Jump to="top" aria-label="Aurora, home" className="brand-home">{inner}</Jump>} />
        </span>
        <ul className="hidden items-center sm:flex">
          {LINKS.map((l) => (
            <li key={l.id}>
              <Jump to={l.id} className="rounded-full px-3 py-2 text-sm text-paper/75 transition-colors hover:text-paper">
                {l.label}
              </Jump>
            </li>
          ))}
        </ul>
        <Jump to="join" className="lp-btn lp-btn-primary ml-1 !min-h-10 !px-4 text-sm">
          Join a pilot
        </Jump>
      </nav>
    </header>
  );
}
