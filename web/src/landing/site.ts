export const SITE_NAME = "Aurora";

export const DEFAULT_LAUNCH_AT = "2027-02-01T23:59:59+05:30"; // end of 1 February 2027, India time
export const DEFAULT_LAUNCH_LABEL = "Pilots open";
export const DEFAULT_CONTACT_EMAIL = "singularity.dev.inc@gmail.com";

// The launch date itself is COUNTDOWN_TARGET in web/src/config.ts. DEFAULT_LAUNCH_AT only covers an unreadable value there.
export const LAUNCH_LABEL = DEFAULT_LAUNCH_LABEL;
export const CONTACT_EMAIL = DEFAULT_CONTACT_EMAIL;

export const TEAM_SIZES = [
  { value: "solo", label: "Just me" },
  { value: "2-4", label: "2–4" },
  { value: "5-10", label: "5–10" },
  { value: "11+", label: "11+" },
] as const;

export type TeamSize = (typeof TEAM_SIZES)[number]["value"];
export const TEAM_SIZE_VALUES = TEAM_SIZES.map((t) => t.value) as [TeamSize, ...TeamSize[]];

export const ANSWER_MAX = 300;
