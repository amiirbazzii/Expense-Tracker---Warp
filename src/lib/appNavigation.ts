import type { MouseEvent } from "react";
import type { AppPath } from "@/app/AppShell";

// Next synchronizes usePathname/useSearchParams and back/forward with
// native history. Only use this inside AppShell, where the screen is local.
type AppHref = AppPath | `${AppPath}?${string}`;

export function navigate(href: AppHref) {
  if (location.pathname + location.search === href) return;
  window.history.pushState(null, "", href);
  window.scrollTo({ top: 0, behavior: "instant" });
}

export function appLink(href: AppHref) {
  return {
    href,
    onClick(event: MouseEvent<HTMLAnchorElement>) {
      // Leave modified clicks and "open in new tab" to the browser.
      if (
        event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey
      ) return;
      event.preventDefault();
      navigate(href);
    },
  };
}
