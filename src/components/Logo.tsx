export function Logo({ size = 32, withText = true }: { size?: number; withText?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <img src="/logo.png" alt="FirstTrackk logo" width={size} height={size} className="rounded-lg" />
      {withText && (
        <span className="text-lg font-extrabold tracking-tight text-brand">FirstTrackk</span>
      )}
    </span>
  )
}
