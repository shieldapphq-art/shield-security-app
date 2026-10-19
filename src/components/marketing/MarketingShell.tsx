import type { ReactNode } from "react";
import { MarketingFooter } from "./MarketingFooter";

type MarketingShellProps = {
  children: ReactNode;
  /** Full-bleed dark hero; pulls under fixed nav via -mt-16 */
  hero?: ReactNode;
  /** Skip shared footer (e.g. print pitch pages) */
  hideFooter?: boolean;
};

/**
 * Dark premium marketing layout: optional full-bleed hero, dark enterprise body.
 * Pulls up under root layout's pt-16 so heroes can be true full-bleed.
 */
export function MarketingShell({ children, hero, hideFooter }: MarketingShellProps) {
  return (
    <div className="marketing -mt-16">
      {hero}
      <div className="bg-[var(--mkt-bg)] text-[var(--mkt-ink)]">
        {children}
        {!hideFooter && <MarketingFooter />}
      </div>
    </div>
  );
}
