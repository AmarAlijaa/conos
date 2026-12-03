"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { IconName, NavItem } from "@/lib/roles";

const PATHS: Record<IconName, string> = {
  today: "M12 3v2M5.6 5.6l1.4 1.4M3 12h2m14 0h2M17 7l1.4-1.4M7 16a5 5 0 1 1 10 0M4 19h16",
  overview: "M4 13h6V4H4v9Zm10 7h6V4h-6v16ZM4 20h6v-3H4v3Z",
  projects: "M3 20V9l9-5 9 5v11M9 20v-6h6v6",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  expenses: "M4 7h16v10H4V7Zm8 2.5v5M9.5 11h4a1.2 1.2 0 0 1 0 2.4h-3a1.2 1.2 0 0 0 0 2.4h4",
  team: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-3A3.5 3.5 0 0 0 6 17.5V19M11 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 8v-1a3 3 0 0 0-2-2.8M16 5.2a3 3 0 0 1 0 5.6",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
};
function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export function NavLinks({ companyId, items, variant }: { companyId: string; items: NavItem[]; variant: "side" | "bottom" }) {
  const path = usePathname();
  const list = variant === "bottom" ? items.filter((i) => i.bottom) : items;
  return (
    <ul className={variant === "bottom" ? "grid" : "space-y-1"} style={variant === "bottom" ? { gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` } : undefined}>
      {list.map((i) => {
        const base = `/c/${companyId}/${i.segment}`;
        const active = path === base || path.startsWith(`${base}/`);
        const href = i.query ? `${base}?${i.query}` : base;
        return (
          <li key={i.segment}>
            {variant === "bottom" ? (
              <Link href={href} aria-current={active ? "page" : undefined}
                className={`relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${active ? "text-steel" : "text-ink-soft"}`}>
                {active && <span className="absolute inset-x-4 top-0 h-1 rounded-b bg-hivis" />}
                <Icon name={i.icon} />{i.label}
              </Link>
            ) : (
              <Link href={href} aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium ${active ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
                <Icon name={i.icon} />{i.label}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
