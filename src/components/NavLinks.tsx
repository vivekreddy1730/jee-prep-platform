"use client";
/** Navigation links that know which page is open (highlight + aria-current). */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";

export interface NavItem {
  href: string;
  label: string;
  short?: string;
  icon: string;
}

/** Path to highlight: the tapped link at once, then the real path once the page arrives. */
function useActivePath() {
  const path = usePathname();
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => setPending(null), [path]);
  return { path: pending ?? path, tap: setPending };
}

const isActive = (path: string, href: string) => (href === "/" || href === "/coach" ? path === href : path === href || path.startsWith(href + "/"));

export function TopNav({ items }: { items: NavItem[] }) {
  const { path, tap } = useActivePath();
  return (
    <nav aria-label="Main" className="hidden flex-1 flex-wrap gap-0.5 lg:flex xl:gap-1">
      {items.map((n) => {
        const on = isActive(path, n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={on ? "page" : undefined}
            onClick={() => tap(n.href)}
            className={`btn-press flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${on ? "bg-brand text-white dark:text-[#0F141C]" : "text-muted hover:bg-surface2 hover:text-fg"}`}
          >
            <Icon name={n.icon} className="hidden h-4 w-4 2xl:block" />
            {n.short ?? n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomTabs({ items }: { items: NavItem[] }) {
  const { path, tap } = useActivePath();
  return (
    <nav aria-label="Quick" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[max(env(safe-area-inset-bottom),6px)] lg:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5 p-1">
        {items.map((n) => {
          const on = isActive(path, n.href) || (n.href === "/more" && ["/reports", "/timetable", "/errors", "/library", "/resources", "/progress"].some((h) => isActive(path, h)));
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={on ? "page" : undefined}
                onClick={() => tap(n.href)}
                className={`btn-press flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${on ? "bg-brand/10 text-brand" : "text-muted"}`}
              >
                <Icon name={n.icon} className="h-5 w-5" strokeWidth={on ? 2.3 : 1.9} />
                {n.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function MenuLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => (
        <Link key={n.href} href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined} className={`flex min-h-tap items-center gap-2 rounded-xl px-3 font-medium hover:bg-surface2 ${isActive(path, n.href) ? "text-brand" : ""}`}>
          <Icon name={n.icon} className="h-4 w-4" />
          {n.label}
        </Link>
      ))}
    </>
  );
}
