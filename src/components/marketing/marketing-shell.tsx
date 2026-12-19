import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import { LazyAssistant } from "./lazy-assistant";

export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1">{children}</main>
      <SiteFooter />
      <LazyAssistant />
    </div>
  );
}
