/** The "Beta Version" button: before and after the countdown it goes to the app, which shows create-team / sign-in when nobody is signed in. */
export function BetaLink({ className }: { className?: string }) {
  return (
    <a className={className} href="#/cockpit">
      Beta Version
    </a>
  );
}
