import { useLayoutEffect, useRef, useState } from "react";
import { formatCurrency } from "@/lib/formatters";
import styles from "./Map.module.css";
import {
  Stone,
  Mountain,
  Diamond,
  Hexagon,
  Cuboid,
  Cylinder,
  Pickaxe,
  Anvil,
  Crown,
  Watch,
  Vault,
  House,
  LandPlot,
  Factory,
  Fuel,
  Leaf,
  Palette,
  Car,
  BriefcaseBusiness,
  Banknote,
  PiggyBank,
  Globe,
  Bitcoin,
  Building2,
  ChartCandlestick,
  Coins,
  Gem,
  Landmark,
  Layers3,
  Wallet,
} from "lucide-react";
import { categoryKey, treemap, type Valuation } from "./model";

const presets = [
  { name: "Gold", color: "#f7ce72", Icon: Coins },
  { name: "Crypto", color: "#bdb3fa", Icon: Bitcoin },
  { name: "Stocks", color: "#8ad7bd", Icon: ChartCandlestick },
  { name: "Cash", color: "#91c9fa", Icon: Wallet },
  { name: "Real estate", color: "#ffa992", Icon: Building2 },
  { name: "Funds", color: "#aee3ec", Icon: Landmark },
  { name: "Silver", color: "#c7d3df", Icon: Gem },
  { name: "Copper", color: "#edac88", Icon: Cylinder },
  { name: "Titanium", color: "#b5c4e0", Icon: Hexagon },
];

export const categories = presets.map((p) => p.name);
export const iconChoices = [
  ...presets.map(({ name, Icon }) => ({ id: name.toLowerCase().replace(" ", "-"), name, Icon })),
  { id: "stone", name: "Stone", Icon: Stone },
  { id: "ore", name: "Ore", Icon: Mountain },
  { id: "diamond", name: "Diamond", Icon: Diamond },
  { id: "ingot", name: "Metal bar", Icon: Cuboid },
  { id: "mining", name: "Mining", Icon: Pickaxe },
  { id: "steel", name: "Steel", Icon: Anvil },
  { id: "car", name: "Vehicle", Icon: Car },
  { id: "business", name: "Business", Icon: BriefcaseBusiness },
  { id: "currency", name: "Currency", Icon: Banknote },
  { id: "savings", name: "Savings", Icon: PiggyBank },
  { id: "global", name: "International", Icon: Globe },
  { id: "jewelry", name: "Jewelry", Icon: Crown },
  { id: "watch", name: "Watch", Icon: Watch },
  { id: "vault", name: "Vault", Icon: Vault },
  { id: "house", name: "House", Icon: House },
  { id: "land", name: "Land", Icon: LandPlot },
  { id: "factory", name: "Factory", Icon: Factory },
  { id: "fuel", name: "Oil", Icon: Fuel },
  { id: "nature", name: "Agriculture", Icon: Leaf },
  { id: "art", name: "Art", Icon: Palette },
  { id: "other", name: "Other", Icon: Layers3 },
];

export function selectedIcon(name: string, icon?: string) {
  return (
    iconChoices.find((choice) => choice.id === icon) ??
    iconChoices.find((choice) => categoryKey(choice.name) === categoryKey(name)) ??
    iconChoices.find((choice) => choice.id === "other")!
  );
}

export function appearance(name: string, icon?: string) {
  const key = categoryKey(name);
  const custom = ["#f5b9d7", "#b9da88", "#ffbe8e", "#86dae1"];
  const hash = Array.from(key).reduce((sum, c) => sum + c.charCodeAt(0), 0);
  const preset = presets.find((p) => categoryKey(p.name) === key) ?? {
    Icon: Layers3,
    color: custom[hash % custom.length],
  };
  return {
    color: preset.color,
    Icon: selectedIcon(name, icon).Icon,
  };
}

export function percent(share: number) {
  if (share > 0 && share < 0.001) return "<0.1%";
  if (share < 1 && share > 0.999) return ">99.9%";
  return Math.round(share * 1000) / 10 + "%";
}

export function CategoryMap({
  items,
  total,
  select,
  expanded = false,
}: {
  expanded?: boolean;
  items: Valuation[];
  total: number;
  select: (name: string, item: Valuation) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 360, height: 256 });
  useLayoutEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width)
        setBounds({ width: Math.floor(contentRect.width), height: Math.floor(contentRect.height) });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { cells } = treemap(items, bounds.width, bounds.height);
  return (
    <div
      ref={container}
      className={"relative " + (expanded ? "flex-1" : "")}
      style={{
        minHeight: Math.max(
          256,
          94 * Math.ceil(items.length / Math.max(1, Math.floor(bounds.width / 108))),
        ),
      }}
      aria-label="Portfolio allocation"
    >
      {cells.map(({ item, x, y, width, height: cellHeight }) => {
        const { color, Icon } = appearance(item.category, item.icon);
        const share = percent(item.value / total);
        const amount = formatCurrency(item.value, item.currency);
        const compact = amount.length * 7.5 > width - 22;
        const display = compact
          ? formatCurrency(1, item.currency).replace(
              "1",
              new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(
                item.value,
              ),
            )
          : amount;
        return (
          <button
            key={item.assetKey ?? item.category}
            type="button"
            onClick={() => select(item.category, item)}
            aria-label={expanded ? "Update " + item.category : item.category + " " + share}
            title={item.category + " · " + share + (expanded ? " · " + amount : "")}
            style={{
              backgroundColor: color,
              color: "#18222b",
              left: x + 2,
              top: y + 2,
              width: width - 4,
              height: cellHeight - 4,
            }}
            className="absolute flex flex-col items-start justify-between overflow-hidden rounded-xl p-2 text-left transition hover:brightness-95 active:scale-[.98] focus-visible:outline-offset-[-3px] [container-type:inline-size]"
          >
            {cellHeight >= 114 && <Icon size={20} className="shrink-0" />}
            <span className={styles.details + " my-auto last:mt-auto last:mb-0"}>
              <span dir="auto" className="line-clamp-2 font-medium">
                {item.category}
              </span>
              <span className={styles.share}>{share}</span>
              {expanded && <span className="block font-medium">{display}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
