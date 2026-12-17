import { CONTACT_EMAIL } from "./site";
import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="relative z-10 border-t border-paper/10 bg-ink">
      <div className="lp-wrap flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Logo size={22} />
          <p className="text-sm text-paper/70">© 2026 Aurora</p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <li>
            <a href="#/privacy" className="text-paper/80 underline-offset-4 hover:underline">
              Privacy
            </a>
          </li>
          <li>
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-paper/80 underline-offset-4 hover:underline">
              {CONTACT_EMAIL}
            </a>
          </li>
        </ul>
      </div>
    </footer>
  );
}
