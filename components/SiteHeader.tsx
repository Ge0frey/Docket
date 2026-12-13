// The ink header used by the landing, the request pages and the reader screens.
// One shape everywhere: wordmark, an optional context label, an optional nav.
import Link from "next/link";

interface Props {
  /** What this screen is, shown beside the wordmark ("Statement check"). */
  context?: string;
  /** The landing's navigation. */
  nav?: boolean;
}

export function SiteHeader({ context, nav = false }: Props) {
  return (
    <header className="site-header band">
      <div className="site-header__inner">
        <Link className="wordmark" href="/">Docket</Link>
        {context && <span className="site-header__context">{context}</span>}
        {nav && (
          <nav className="site-nav" aria-label="Main">
            <a href="/#how">How it works</a>
            <a href="/#readers">For readers</a>
            <Link className="btn btn--ghost btn--small" href="/ask">Ask for proof</Link>
          </nav>
        )}
      </div>
    </header>
  );
}
