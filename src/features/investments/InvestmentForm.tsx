import { useI18n } from "@/i18n/useI18n";
import { Input } from "@/components/Input";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Pencil, Trash2, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { BottomSheet } from "@/components/BottomSheet";
import { localDataStore } from "@/lib/store";
import { appearance, selectedIcon, categories, iconChoices } from "./CategoryMap";
import {
  assetKey,
  revisedTotal,
  categoryKey,
  parseAmount,
  valuationError,
  type Currency,
  type Valuation,
} from "./model";

const label = "block text-sm font-medium text-ink-primary";

export function InvestmentForm({
  current,
  initial,
  onRemoved,
  currency,
  items,
  close,
}: {
  current?: Valuation;
  initial: string;
  onRemoved?: () => void;
  currency: Currency;
  items: Valuation[];
  close: () => void;
}) {
  const { errorText, t } = useI18n();
  const [removing, setRemoving] = useState(false);
  const [category, setCategory] = useState(initial);
  const [icon, setIcon] = useState(() => selectedIcon(initial, current?.icon).id);
  const [amount, setAmount] = useState(current ? String(current.value) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const value = parseAmount(amount);
  const duplicate = (name: string) =>
    items.some((i) => i !== current && categoryKey(i.category) === categoryKey(name));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const entry = {
      category: removing && current ? current.category : category.trim(),
      assetKey: current ? assetKey(current) : crypto.randomUUID(),
      icon,
      currency,
      value: removing ? 0 : value,
      holdings: removing ? [] : (current?.holdings ?? []),
    };
    if (!removing && duplicate(category))
      return setError(t("Already in your portfolio. Open the category to update it."));
    if (!removing && value === 0) return setError(t("Enter a positive total."));
    const message = valuationError(entry);
    if (message) return setError(errorText(message));
    setSaving(true);
    try {
      await localDataStore.recordInvestment(entry);
      if (removing) onRemoved?.();
      close();
    } catch {
      setError(t("Could not save this update. Try again."));
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open
      onClose={() => !saving && close()}
      leftAction={
        current &&
        !removing && (
          <button
            type="button"
            aria-label={t("Remove category")}
            title={t("Remove category")}
            disabled={saving}
            className="grid size-11 place-items-center rounded-full text-danger-text hover:bg-surface-sunken"
            onClick={() => {
              setError("");
              setRemoving(true);
            }}
          >
            <Trash2 size={19} />
          </button>
        )
      }
      title={removing ? t("Remove asset?") : current ? t("Edit asset") : t("Add asset")}
    >
      <form onSubmit={handleSubmit} onChange={() => setError("")} className="space-y-4">
        {removing ? (
          <p className="text-sm text-ink-secondary">
            {t("Remove {name} and its holdings from the current portfolio? Previous values will stay in your history.", { name: current?.category ?? "" })}
          </p>
        ) : (
          <>
            <div>
              <div className="flex items-end gap-3">
                <IconPicker category={category} icon={icon} onSelect={setIcon} />
                <label className={label + " min-w-0 flex-1"}>
                  {t("Category")}
                  <Input
                    className="mt-2 text-base"
                    placeholder={t("Enter category")}
                    maxLength={48}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                </label>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {categories
                  .filter((name) => !duplicate(t(name)))
                  .map((name) => (
                    <button
                      type="button"
                      key={name}
                      onClick={() => {
                        setCategory(t(name));
                        if (!current) setIcon(selectedIcon(name).id);
                        setError("");
                      }}
                      aria-pressed={category === t(name)}
                      className="rounded-full bg-surface-sunken px-3 py-2 text-xs aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    >
                      {t(name)}
                    </button>
                  ))}
              </div>
            </div>
            <label className={label}>
              {t("Total value")}
              <CurrencyInput
                className="mt-2 text-base"
                aria-label={t("Total value")}
                value={amount}
                currencySymbol={currency}
                onChangeValue={setAmount}
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <Button
          className="w-full"
          type="submit"
          loading={saving}
          size="medium"
          variant={removing ? "danger" : "default"}
        >
          {removing ? t("Confirm removal") : current ? t("Save update") : t("Add to portfolio")}
        </Button>
        {removing && (
          <button
            type="button"
            disabled={saving}
            className="w-full py-2 text-sm"
            onClick={() => {
              setError("");
              setRemoving(false);
            }}
          >
            {t("Cancel")}
          </button>
        )}
      </form>
    </BottomSheet>
  );
}

export function HoldingForm({
  current,
  index,
  close,
}: {
  current: Valuation;
  index: number;
  close: () => void;
}) {
  const { errorText, formatCurrency, t } = useI18n();
  const previous = current.holdings[index];
  const [name, setName] = useState(previous?.name ?? "");
  const [amount, setAmount] = useState(String(previous?.value ?? ""));
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const holding = { ...previous, name: name.trim(), value: parseAmount(amount) };
  const value = removing ? current.value : revisedTotal(current, index, holding.value);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!removing && !amount.trim()) return setError(t("Enter the holding value."));
    const holdings = [...current.holdings];
    if (removing) holdings.splice(index, 1);
    else holdings[index] = holding;
    const entry = {
      category: current.category,
      assetKey: assetKey(current),
      currency: current.currency,
      ...(current.icon && { icon: current.icon }),
      holdings,
      value,
    };
    const message = valuationError(entry);
    if (message) return setError(errorText(message));
    setSaving(true);
    try {
      await localDataStore.recordInvestment(entry);
      close();
    } catch {
      setError(t("Could not save this holding. Try again."));
      setSaving(false);
    }
  }
  return (
    <BottomSheet
      open
      onClose={() => !saving && close()}
      title={removing ? t("Remove holding?") : previous ? t("Edit holding") : t("Add holding")}
    >
      <form onSubmit={submit} onChange={() => setError("")} className="space-y-4">
        {removing ? (
          <p className="text-sm">
            {t("Remove {name} from the breakdown? The total value of {category} will stay the same.", { name: previous.name, category: current.category })}
          </p>
        ) : (
          <>
            <label className={label}>
              {t("Holding name")}
              <Input
                className="mt-2 text-base"
                value={name}
                maxLength={48}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("e.g. Bitcoin")}
              />
            </label>
            <label className={label}>
              {t("Holding value")}
              <CurrencyInput
                className="mt-2 text-base"
                aria-label={t("Holding value")}
                value={amount}
                currencySymbol={current.currency}
                onChangeValue={setAmount}
              />
            </label>
            <p className="rounded-xl bg-surface-sunken p-3 text-sm">
              {current.category}  {t("total ·")}{" "}
              {Number.isFinite(value) ? formatCurrency(value, current.currency) : "—"}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <Button
          size="medium"
          loading={saving}
          className="w-full"
          variant={removing ? "danger" : "default"}
          type="submit"
        >
          {removing ? t("Confirm removal") : previous ? t("Save update") : t("Save holding")}
        </Button>
        {previous && (
          <button
            type="button"
            disabled={saving}
            className="w-full py-2 text-sm text-danger-text"
            onClick={() => {
              setRemoving(!removing);
              setError("");
            }}
          >
            {removing ? t("Cancel") : t("Remove holding")}
          </button>
        )}
      </form>
    </BottomSheet>
  );
}

function IconPicker({
  category,
  icon,
  onSelect,
}: {
  category: string;
  icon: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const { Icon: Preview, color } = appearance(category, icon);
  return (
    <>
      <button
        type="button"
        aria-label={t("Edit category icon")}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="relative grid size-14 shrink-0 place-items-center rounded-field text-[#18222b]"
        style={{ backgroundColor: color }}
      >
        <Preview size={26} />
        <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full border-2 border-surface-raised bg-accent text-accent-foreground">
          <Pencil size={12} />
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-label={t("Category icon")}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm max-h-[80dvh] overflow-y-auto rounded-2xl bg-surface-raised text-ink-primary shadow-raised backdrop:bg-surface-overlay"
      >
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">{t("Category icon")}</h3>
            <button
              type="button"
              aria-label={t("Close icon picker")}
              className="grid size-11 place-items-center rounded-full hover:bg-surface-hover"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5">
            {iconChoices.map(({ id, name, Icon }) => (
              <button
                key={id}
                type="button"
                aria-label={t("{name} icon", { name: t(name) })}
                title={t(name)}
                aria-pressed={icon === id}
                onClick={() => {
                  onSelect(id);
                  dialog.current?.close();
                }}
                className="grid min-h-11 place-items-center rounded-xl bg-surface-sunken hover:bg-surface-hover aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              >
                <Icon size={20} />
              </button>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
