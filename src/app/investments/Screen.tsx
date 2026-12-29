"use client";

import { useI18n } from "@/i18n/useI18n";
import { motion, useReducedMotion } from "framer-motion";
import { useMemo, useState, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { navigate } from "@/lib/appNavigation";
import { AssetPage } from "@/features/investments/AssetPage";
import { Button } from "@/components/Button";
import AppHeader from "@/components/AppHeader";
import { BottomNav } from "@/components/BottomNav";
import { useSettings } from "@/contexts/SettingsContext";
import { useLocalData } from "@/hooks/useLocalData";
import { CategoryMap } from "@/features/investments/CategoryMap";
import { History } from "@/features/investments/History";
import { InvestmentForm } from "@/features/investments/InvestmentForm";
import { assetKey, portfolio, type Currency, type Valuation } from "@/features/investments/model";

const example = ["Gold", "Crypto", "Stocks", "Cash"] as const;

export default function InvestmentsPage() {
  const { formatCurrency, formatDate, t } = useI18n();
  const samples: Valuation[] = example.map((name, i) => ({
  category: t(name),
  icon: name.toLowerCase(),
  value: [45, 25, 18, 12][i],
  holdings: [],
  currency: "USD",
  recordedAt: 0,
}));
  const { settings, isLoading: loadingSettings } = useSettings();
  const { investments, isLoading, investmentBackendMissing } = useLocalData();
  const preferred = settings?.currency ?? "USD";
  const calendar = settings?.calendar ?? "gregorian";
  const [selected, setSelected] = useState<Currency>();
  const reducedMotion = useReducedMotion();
  const params = useSearchParams();
  const key = params.get("asset");
  const currency =
    investments.find((e) => e.currency === params.get("currency"))?.currency ?? selected ?? preferred;
  const currencies = [...new Set([preferred, ...investments.map((e) => e.currency)])];
  const [editing, setEditing] = useState<string | null>(null);
  const { categories, total, history } = useMemo(
    () => portfolio(investments, currency),
    [investments, currency],
  );
  const money = (n: number) => formatCurrency(n, currency);
  const loading = isLoading || loadingSettings;
  const active = categories.find((item) => assetKey(item) === key);
  const pages = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = pages.current;
    if (!root) return;
    // Touch uses native snapping. For wheels, start only one transition per gesture.
    let moving = false;
    let timer: number;
    function switchPage(event: WheelEvent) {
      if (!root || event.ctrlKey || !event.deltaY || window.matchMedia("(pointer: coarse)").matches)
        return;
      const second = root.children[1];
      if (!(second instanceof HTMLElement)) return;
      if (moving) {
        event.preventDefault();
        return;
      }
      const top = second.offsetTop;
      const bottomOfMap = Math.max(0, top - root.clientHeight);
      const down = event.deltaY > 0;
      if (
        down
          ? root.scrollTop < bottomOfMap - 1 || root.scrollTop >= top - 1
          : root.scrollTop > top + 1 || root.scrollTop <= bottomOfMap + 1
      )
        return;
      event.preventDefault();
      moving = true;
      root.scrollTo({
        top: down ? top : bottomOfMap,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
      timer = window.setTimeout(() => {
        moving = false;
      }, 500);
    }
    root.addEventListener("wheel", switchPage, { passive: false });
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener("wheel", switchPage);
    };
  }, [active, investmentBackendMissing]);
  if (investmentBackendMissing && !investments.length) {
    return (
      <>
        <AppHeader />
        <main className="mx-auto max-w-md px-4 pt-28 text-ink-secondary" role="status">
          {t("Portfolio sync is not available on the server yet. Please try again later.")}
        </main>
        <BottomNav />
      </>
    );
  }
  if (active)
    return (
      <AssetPage
        key={active.recordedAt}
        current={active}
        calendar={calendar}
        items={categories}
        records={history
          .map((point) => point.entry)
          .filter((entry) => assetKey(entry) === key)
          .reverse()}
      />
    );
  const latest = history.at(-1)?.entry;
  return (
    <div className="min-h-screen bg-surface-page text-ink-primary">
      <AppHeader
        right={
          !loading &&
          total > 0 && (
            <Button variant="secondary" size="small" onClick={() => setEditing("")}>
              {t("Add asset")}
            </Button>
          )
        }
      />
      <motion.main
        initial={reducedMotion ? false : { opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        ref={pages}
        className="fixed inset-x-0 top-[69px] bottom-[81px] mx-auto max-w-md pointer-coarse:snap-y pointer-coarse:snap-mandatory overflow-y-auto overscroll-none px-4 scrollbar-hide"
      >
        {loading ? (
          <p role="status">{t("Loading portfolio…")}</p>
        ) : (
          <>
            <div className="flex min-h-full snap-start snap-always flex-col gap-4 py-4">
              {currencies.length > 1 && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    {currencies.map((c) => (
                      <button
                        key={c}
                        aria-pressed={c === currency}
                        className="rounded-full bg-surface-sunken px-3 py-2 text-xs aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                        onClick={() => {
                          if (params.has("asset") || params.has("currency")) {
                            window.history.replaceState(null, "", "/investments");
                          }
                          setSelected(c);
                        }}
                      >
                        {c === "IRR" ? t("Toman") : c}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-ink-secondary">{t("Each currency has a separate portfolio.")}</p>
                </div>
              )}
              {total > 0 && latest ? (
                <>
                  <section className="space-y-1">
                    <p className="text-sm text-ink-secondary">{t("Total portfolio value")}</p>
                    <p className="break-words text-3xl font-semibold tracking-tight">{money(total)}</p>
                    <p className="text-xs text-ink-secondary">
                      {t("Last manual update ·")} {formatDate(latest.recordedAt, calendar)}
                    </p>
                  </section>
                  <CategoryMap
                    items={categories}
                    total={total}
                    select={(_, item) =>
                      navigate(
                        `/investments?asset=${encodeURIComponent(assetKey(item))}&currency=${currency}`,
                      )
                    }
                    expanded
                  />
                </>
              ) : (
                <section className="space-y-5">
                  <div className="space-y-2">
                    <h2 className="text-2xl font-semibold tracking-tight">{t("Build your portfolio")}</h2>
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {t("Start with the current value of one asset category. You can add individual holdings anytime.")}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-ink-secondary">
                      {t("Example allocation · Tap a category to start")}
                    </p>
                    <CategoryMap items={samples} total={100} select={setEditing} />
                  </div>
                  <Button variant="secondary" size="small" onClick={() => setEditing("")}>
                    {t("Add asset")}
                  </Button>
                </section>
              )}
            </div>
            {history.length > 0 && (
              <div className="flex min-h-full snap-start snap-always flex-col gap-3 py-3">
                <History
                  key={currency + history.length}
                  history={history}
                  calendar={calendar}
                  currency={currency}
                />
              </div>
            )}
          </>
        )}
      </motion.main>
      {editing !== null && (
        <InvestmentForm
          key={currency}
          initial={editing}
          current={categories.find((c) => c.category === editing)}
          items={categories}
          currency={currency}
          close={() => setEditing(null)}
        />
      )}
      <BottomNav />
    </div>
  );
}
