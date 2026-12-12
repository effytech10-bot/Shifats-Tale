/**
 * Slim bar at the top of the window while the next page loads.
 * The current page stays visible and usable underneath it.
 */
export function PageProgressBar({ label = "Loading page" }: { label?: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-busy="true"
      className="fixed top-0 left-0 right-0 z-[9999] h-1 overflow-hidden pointer-events-none"
    >
      <div className="page-progress-bar h-full w-full origin-left bg-accent" />
    </div>
  );
}
