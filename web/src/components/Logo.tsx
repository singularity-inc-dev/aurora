// The one logo: web/public/assets/aurora-logo.png (transparent background). Same file in dark and light; never recoloured or redrawn.
export default function Logo({ size = 28 }: { size?: number }) {
  return <img src="/assets/aurora-logo.png" alt="" aria-hidden="true" data-brand-icon style={{ height: size, width: 'auto', display: 'block' }} />
}
