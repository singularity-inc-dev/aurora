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
| ML.ai (Pixis) | Not reachable (`pixis.ai` is not on the allow-list). Nothing captured. |

So there is no honest visual comparison for three of the four. These notes do not describe their layouts, tab counts or colours, because they were not seen.

## What was seen (GitHub, text structure only)

- **Nav layout:** a top bar with grouped drop-down menus (Products, Developers and similar), a sign-in link at the right. Each menu groups many items under a few headings instead of listing them all in the bar.
- **Number of tabs:** a handful of top-level groups; the detail sits one level down.
- **Primary action:** sign-in / start links at the right edge of the bar.
- **Colour use and empty states:** not captured (page was unstyled).

## Rules Aurora now follows (the owner's brief, applied)

- **Nav layout:** one bar, four tabs at most: Cockpit, Work (Handover, Board, Agents), Ledger, Team (Team, Credits). Screens that belong together share a tab and switch with a quiet section bar under the header.
- **Number of tabs:** 4 (was 7). A test checks it.
- **Primary action:** one filled button per screen. Cockpit: Approve on the first card you can approve (Send is plain). Handover: Hand over. Credits: Buy credits. Team: Add person. Sign-in screen: Sign in. Landing: Try the demo, or Open app once live.
- **Colour use:** three colours only: neutral greys for surfaces and text, one green accent for the main action and "ok", one amber for warnings. The cyan accent, the gradients and the light theme's tinted hero are gone. Both themes share the same corner radius and no shadows.
- **Empty states:** a plain one-line sentence that says what is missing and what to do ("No open tasks yet. Add one below."). No illustrations.
- **Spacing:** one scale (8, 12, 16, 24 px) used for panel headers, rows, table cells and every gap between panels.
