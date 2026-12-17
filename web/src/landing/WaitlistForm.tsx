
import { useId, useRef, useState, type FormEvent } from "react";
import { ANSWER_MAX, TEAM_SIZES } from "./site";

type Status = "idle" | "submitting" | "created" | "duplicate";
type Errors = Partial<Record<"email" | "teamSize" | "answer" | "form", string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function Check() {
  return (
    <svg viewBox="0 0 56 56" width="56" height="56" fill="none" aria-hidden="true">
      <circle className="lp-check-circle" cx="28" cy="28" r="26" stroke="#2BE37A" strokeWidth="2" strokeLinecap="round" transform="rotate(-90 28 28)" />
      <path className="lp-check-tick" d="M17 29.5l7.5 7.5L39.5 20" stroke="#2BE37A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WaitlistForm() {
  const uid = useId();
  const id = (n: string) => `${uid}-${n}`;
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Errors>({});
  const [count, setCount] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "submitting") return;
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    const teamSize = String(fd.get("teamSize") ?? "");
    const answer = String(fd.get("answer") ?? "").trim();
    const website = String(fd.get("website") ?? "");

    const next: Errors = {};
    if (!EMAIL_RE.test(email)) next.email = "Enter a valid email address.";
    if (!teamSize) next.teamSize = "Pick your team size.";
    if (answer.length > ANSWER_MAX) next.answer = `Keep it to ${ANSWER_MAX} characters.`;
    setErrors(next);
    if (Object.keys(next).length) {
      const first = next.email ? "email" : next.teamSize ? "teamSize" : "answer";
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }

    setStatus("submitting");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, teamSize, answer, website }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: "created" | "duplicate";
        message?: string;
        fields?: Errors;
      };
      if (res.ok && data.ok) {
        setStatus(data.status === "duplicate" ? "duplicate" : "created");
        return;
      }
      setStatus("idle");
      setErrors({ ...(data.fields ?? {}), form: data.message ?? "Something went wrong. Please try again." });
    } catch {
      setStatus("idle");
      setErrors({ form: "We couldn't reach the server. Check your connection and try again." });
    } finally {
      clearTimeout(timeout);
    }
  }

  if (status === "created" || status === "duplicate") {
    return (
      <div className="lp-panel flex items-center gap-5 p-6" role="status">
        <Check />
        <div>
          <p className="text-xl font-light tracking-tight">
            {status === "duplicate" ? "You're already on the list." : "You're on the list."}
          </p>
          <p className="mt-1 text-[0.9375rem] text-paper/70">
            {status === "duplicate"
              ? "Nothing more to do. We'll be in touch about pilots."
              : "We'll email you about private pilots. No spam."}
          </p>
        </div>
      </div>
    );
  }

  const busy = status === "submitting";

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate aria-labelledby={id("title")} className="lp-panel relative p-5 sm:p-6" aria-busy={busy}>
      <h2 id={id("title")} className="text-xl font-light tracking-tight">
        Join a pilot
      </h2>

      <div className="mt-5">
        <label htmlFor={id("email")} className="mb-2 block text-sm text-paper/80">
          Email
        </label>
        <input
          id={id("email")}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          placeholder="you@company.com"
          className="lp-field"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? id("email-err") : undefined}
        />
        {errors.email && (
          <p id={id("email-err")} className="mt-2 text-sm text-[#ff9b9b]">
            {errors.email}
          </p>
        )}
      </div>

      <fieldset className="mt-5" aria-describedby={errors.teamSize ? id("size-err") : undefined}>
        <legend className="mb-2 text-sm text-paper/80">Team size</legend>
        <div className="flex flex-wrap gap-2">
          {TEAM_SIZES.map((t, i) => (
            <label key={t.value} className="relative">
              <input type="radio" name="teamSize" value={t.value} required={i === 0} className="peer sr-only" />
              <span className="lp-chip">{t.label}</span>
            </label>
          ))}
        </div>
        {errors.teamSize && (
          <p id={id("size-err")} className="mt-2 text-sm text-[#ff9b9b]">
            {errors.teamSize}
          </p>
        )}
      </fieldset>

      <div className="mt-5">
        <label htmlFor={id("answer")} className="mb-2 block text-sm text-paper/80">
          What would you hand to an agent for 2 hours? <span className="text-paper/60">(optional)</span>
        </label>
        <textarea
          id={id("answer")}
          name="answer"
          rows={3}
          maxLength={ANSWER_MAX}
          className="lp-field resize-y"
          onChange={(e) => setCount(e.currentTarget.value.length)}
          aria-invalid={errors.answer ? true : undefined}
          aria-describedby={`${id("count")}${errors.answer ? ` ${id("answer-err")}` : ""}`}
        />
        <p id={id("count")} className="mt-1.5 text-right font-mono text-xs text-paper/60">
          {count}/{ANSWER_MAX}
        </p>
        {errors.answer && (
          <p id={id("answer-err")} className="text-sm text-[#ff9b9b]">
            {errors.answer}
          </p>
        )}
      </div>

      <div className="lp-hp" aria-hidden="true">
        <label>
          Website (leave this empty)
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" className="lp-btn lp-btn-primary w-full sm:w-auto" disabled={busy}>
          {busy ? "Joining…" : "Join a pilot"}
        </button>
        <p className="text-sm text-paper/60">Free for pilots. We never sell your email.</p>
      </div>

      <p role="alert" className="mt-4 text-sm text-[#ff9b9b] empty:hidden">
        {errors.form}
      </p>
    </form>
  );
}
