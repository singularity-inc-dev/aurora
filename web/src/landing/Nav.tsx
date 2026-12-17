import { Logo } from "./Logo";
import { Jump } from "./jump";
import { BetaLink } from "./BetaLink";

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
        <Jump to="top" aria-label="Aurora, home" className="mr-1 flex items-center gap-2 rounded-full pr-2">
          <Logo size={20} />
          <span className="text-[0.9375rem] font-medium tracking-tight">Aurora</span>
        </Jump>
        <ul className="hidden items-center sm:flex">
          {LINKS.map((l) => (
            <li key={l.id}>
              <Jump to={l.id} className="rounded-full px-3 py-2 text-sm text-paper/75 transition-colors hover:text-paper">
                {l.label}
              </Jump>
            </li>
          ))}
        <li>
            <BetaLink className="rounded-full px-3 py-2 text-sm text-paper/75 transition-colors hover:text-paper" />
          </li>
        </ul>
        <Jump to="join" className="lp-btn lp-btn-primary ml-1 !min-h-10 !px-4 text-sm">
          Join a pilot
        </Jump>
      </nav>
    </header>
  );
}
