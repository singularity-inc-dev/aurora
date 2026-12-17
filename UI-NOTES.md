# UI notes: what was looked at, and what Aurora took from it

Reference only. Nothing here is copied: no text, logos, images or exact layouts.

## What could be captured

Screenshots were taken with Playwright from public pages only and saved to `ui-refs/` (ignored by git).
The session's network allow-list decided what was reachable:

| Product | Result |
|---|---|
| GitHub (Copilot / agents page) | Page loaded, but GitHub's stylesheet host was blocked, so the screenshot is unstyled. Only its navigation structure is usable. |
| OpenHands | Not reachable (connection refused by the network allow-list). Nothing captured. |
| Cursor | Not reachable (same). Nothing captured. |
| ML.ai (Pixis) | Allowed after the first try, then loaded. The screenshot caught only its intro animation (a pale page with one "Skip intro" link); its image host is blocked. Navigation text was readable. It is an advertising product, not a coding-agent one. |

So there is no real visual comparison for any of them. These notes do not describe OpenHands or Cursor at all, and only describe GitHub and Pixis from their navigation text.

## What was seen (GitHub, text structure only)

- **Nav layout:** a top bar with grouped drop-down menus (Products, Developers and similar), a sign-in link at the right. Each menu groups many items under a few headings instead of listing them all in the bar.
- **Number of tabs:** a handful of top-level groups; the detail sits one level down.
- **Primary action:** sign-in / start links at the right edge of the bar.
- **Colour use and empty states:** not captured (page was unstyled).

## What was seen (Pixis, text and one screen)

- **Nav layout:** a bar with a few drop-down groups (Products, Solutions) and plain links (Integrations, Compliance).
- **Primary action:** one "Get a demo" button, repeated at the top and further down.
- **Colour use:** the one screen captured is a pale off-white page with dark green text and no other colour.
- **Empty states:** not captured.

## Rules Aurora now follows (the owner's brief, applied)

- **Nav layout:** one bar, four tabs at most: Cockpit, Work (Handover, Board, Agents), Ledger, Team (Team, Credits). Screens that belong together share a tab and switch with a quiet section bar under the header.
- **Number of tabs:** 4 (was 7). A test checks it.
- **Primary action:** one filled button per screen. Cockpit: Approve on the first card you can approve (Send is plain). Handover: Hand over. Credits: Buy credits. Team: Add person. Sign-in screen: Sign in. Landing: not part of this simplification (it is the original standalone page, ported unchanged).
- **Colour use:** three colours only: neutral greys for surfaces and text, one green accent for the main action and "ok", one amber for warnings. The cyan accent, the gradients and the light theme's tinted hero are gone. Both themes share the same corner radius and no shadows.
- **Empty states:** a plain one-line sentence that says what is missing and what to do ("No open tasks yet. Add one below."). No illustrations.
- **Spacing:** one scale (8, 12, 16, 24 px) used for panel headers, rows, table cells and every gap between panels.
