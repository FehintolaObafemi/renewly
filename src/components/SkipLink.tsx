interface SkipLinkProps {
  /** The id of the element to move keyboard focus to. It must be focusable. */
  targetId: string;
}

/**
 * The first stop for keyboard users: jumps past the navigation to the page content.
 * Hidden until it receives focus.
 *
 * It is a button rather than an `href="#main"` link because the part of the URL after
 * the "#" belongs to the router (HashRouter), so an in-page anchor would change the route.
 */
export function SkipLink({ targetId }: SkipLinkProps) {
  return (
    <button
      type="button"
      onClick={() => document.getElementById(targetId)?.focus()}
      className="sr-only rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 dark:bg-teal-400 dark:text-slate-950"
    >
      Skip to main content
    </button>
  );
}
