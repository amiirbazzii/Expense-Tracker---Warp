import { Input } from "@/components/Input";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Pencil, Trash2, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { BottomSheet } from "@/components/BottomSheet";
import { formatCurrency } from "@/lib/formatters";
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
      return setError("Already in your portfolio. Open the category to update it.");
    if (!removing && value === 0) return setError("Enter a positive total.");
    const message = valuationError(entry);
    if (message) return setError(message);
    setSaving(true);
    try {
      await localDataStore.recordInvestment(entry);
      if (removing) onRemoved?.();
      close();
    } catch {
      setError("Could not save this update. Try again.");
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
            aria-label="Remove category"
            title="Remove category"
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
      title={removing ? "Remove asset?" : current ? "Edit asset" : "Add asset"}
    >
      <form onSubmit={handleSubmit} onChange={() => setError("")} className="space-y-4">
        {removing ? (
          <p className="text-sm text-ink-secondary">
            Remove {current?.category} and its holdings from the current portfolio? Previous values will
            stay in your history.
          </p>
        ) : (
          <>
            <div>
              <div className="flex items-end gap-3">
                <IconPicker category={category} icon={icon} onSelect={setIcon} />
                <label className={label + " min-w-0 flex-1"}>
                  Category
                  <Input
                    className="mt-2 text-base"
                    placeholder="Enter category"
                    maxLength={48}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                </label>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {categories
                  .filter((name) => !duplicate(name))
                  .map((name) => (
                    <button
                      type="button"
                      key={name}
                      onClick={() => {
                        setCategory(name);
                        if (!current) setIcon(selectedIcon(name).id);
                        setError("");
                      }}
                      aria-pressed={category === name}
                      className="rounded-full bg-surface-sunken px-3 py-2 text-xs aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    >
                      {name}
                    </button>
                  ))}
              </div>
            </div>
            <label className={label}>
              Total value
              <CurrencyInput
                className="mt-2 text-base"
                aria-label="Total value"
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
          {removing ? "Confirm removal" : current ? "Save update" : "Add to portfolio"}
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
            Cancel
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
    if (!removing && !amount.trim()) return setError("Enter the holding value.");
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
    if (message) return setError(message);
    setSaving(true);
    try {
      await localDataStore.recordInvestment(entry);
      close();
    } catch {
      setError("Could not save this holding. Try again.");
      setSaving(false);
    }
  }
  return (
    <BottomSheet
      open
      onClose={() => !saving && close()}
      title={removing ? "Remove holding?" : previous ? "Edit holding" : "Add holding"}
    >
      <form onSubmit={submit} onChange={() => setError("")} className="space-y-4">
        {removing ? (
          <p className="text-sm">
            Remove {previous.name} from the breakdown? The total value of {current.category} will stay
            the same.
          </p>
        ) : (
          <>
            <label className={label}>
              Holding name
              <Input
                className="mt-2 text-base"
                value={name}
                maxLength={48}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bitcoin"
              />
            </label>
            <label className={label}>
              Holding value
              <CurrencyInput
                className="mt-2 text-base"
                aria-label="Holding value"
                value={amount}
                currencySymbol={current.currency}
                onChangeValue={setAmount}
              />
            </label>
            <p className="rounded-xl bg-surface-sunken p-3 text-sm">
              {current.category} total ·{" "}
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
          {removing ? "Confirm removal" : previous ? "Save update" : "Save holding"}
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
            {removing ? "Cancel" : "Remove holding"}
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
  const dialog = useRef<HTMLDialogElement>(null);
  const { Icon: Preview, color } = appearance(category, icon);
  return (
    <>
      <button
        type="button"
        aria-label="Edit category icon"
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
        aria-label="Category icon"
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
            <h3 className="font-semibold">Category icon</h3>
            <button
              type="button"
              aria-label="Close icon picker"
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
                aria-label={name + " icon"}
                title={name}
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
