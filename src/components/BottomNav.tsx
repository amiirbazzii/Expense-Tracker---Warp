"use client";

import { useI18n } from "@/i18n/useI18n";
import { usePathname } from "next/navigation";
import { appLink } from "@/lib/appNavigation";
import { motion } from "framer-motion";
import { CirclePlus, ChartPie, ChartNoAxesCombined, Settings } from "lucide-react";

const navItems = [
  {
    href: "/add",
    icon: CirclePlus,
    label: "Add",
  },
  {
    href: "/dashboard",
    icon: ChartPie,
    label: "Report",
  },
  {
    href: "/investments",
    icon: ChartNoAxesCombined,
    label: "Portfolio",
  },
  {
    href: "/settings",
    icon: Settings,
    label: "Settings",
  },
] as const;

export function BottomNav() {
  const { t } = useI18n();
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-surface-raised border-t border-border-subtle px-4 pt-2 pb-3 z-40">
      <div className="flex justify-around max-w-md mx-auto">
        {navItems.map((item) => {
          const isActive = pathname === item.href ||
            (item.href === "/add" && (pathname === "/expenses" || pathname === "/income" || pathname.startsWith("/expenses/edit") || pathname.startsWith("/income/edit")));
          const Icon = item.icon;

          return (
            <motion.a
              key={item.href}
              {...appLink(item.href)}
              aria-current={isActive ? "page" : undefined}
              whileTap={{ scale: 0.95 }}
              className={`flex flex-col items-center p-2 min-w-[44px] min-h-[44px] justify-center ${isActive ? "text-ink-primary" : "text-ink-tertiary"
                }`}
            >
              <Icon size={24} className={isActive ? "stroke-[2.5px]" : "stroke-[2px]"} />
              <span className={`text-xs mt-1 ${isActive ? "font-semibold text-ink-primary" : "font-normal text-ink-tertiary"
                }`}>{t(item.label)}</span>
            </motion.a>
          );
        })}
      </div>
    </nav>
  );
}

