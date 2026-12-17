# Landing page: original vs Aurora

Pairs of screenshots at 1440 and 390 wide: `original-*` and `aurora-*`.

- **Original** = the standalone Next.js page, built and run locally from `hemanphadvas/singularity-landing` at commit 05b081c. The live page (singularity-landing-eight.vercel.app) is behind Vercel's Security Checkpoint, which blocks automated browsers, so it could not be captured. It is the same source.
- **Aurora** = `/` in the web app (production build).
- Known differences: the nav has "Try the demo" (desktop); on phones a "Want to see it first?" line sits under the form. Countdown seconds and particle positions change from load to load.
