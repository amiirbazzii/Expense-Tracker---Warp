import { useRef } from "react";
import { Check, CreditCard, Plus, X } from "lucide-react";
import { Button } from "@/components/Button";
import { InputContainer } from "@/components/InputContainer";
import { PreferenceSelect } from "@/components/settings/PreferenceSelect";
import { useI18n } from "@/i18n/useI18n";
import { parseDigits } from "@/lib/formatters";

const normalize = (name: string) => parseDigits(name.trim()).toLowerCase();

export function cardProblem(name: string, others: string[]) {
  // A card is just a label. Reject likely card numbers, including pasted
  // numbers with spaces, hyphens or Persian digits, before writing locally.
  if (/\d{12}/.test(parseDigits(name).replace(/[\s-]/g, ""))) {
    return "Use a nickname, never your card number.";
  }
  if (name.trim() && others.some((other) => normalize(other) === normalize(name))) {
    return "Choose a different name for each card.";
  }
}

export function CardNames({ existing, names, setNames, draft, setDraft }: {
  existing: string[];
  names: string[];
  setNames: (names: string[]) => void;
  draft: string;
  setDraft: (name: string) => void;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const used = [...existing, ...names];
  const problem = cardProblem(draft, used);

  function addAnother() {
    if (!draft.trim() || problem) return;
    setNames([...names, draft.trim()]);
    setDraft("");
    input.current?.focus();
  }

  const suggestions = (["Main card", "Cash", "Work card"] as const)
    .map((key) => t(key))
    .filter((name) => !cardProblem(name, used))
    .map((name) => ({ value: name, label: name }));

  return (
    <>
      <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-app p-4">
        <div>
          <label htmlFor="cardName" className="text-lg font-semibold">{t("Nickname")}</label>
          <p id="cardHint" aria-live="polite" className={`text-sm ${problem ? "text-danger-text" : "text-ink-secondary"}`}>
            {t(problem ?? "No card number needed.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <InputContainer leftIcon={CreditCard} className="min-w-0 flex-grow" contentClassName="h-full">
            <input
              id="cardName"
              dir="auto"
              ref={input}
              value={draft}
              onFocus={(event) => {
                if (draft === t("Main card")) event.target.select();
              }}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  addAnother();
                }
              }}
              autoComplete="off"
              className="w-full border-0 bg-transparent text-ink-primary outline-none placeholder:text-ink-secondary"
              placeholder={t("Card name ...")}
              aria-describedby="cardHint"
              aria-invalid={!!problem}
            />
          </InputContainer>
          <Button
            type="button"
            onClick={addAnother}
            disabled={!draft.trim() || !!problem}
            size="medium"
            buttonType="icon"
            icon={<Plus size={20} />}
            aria-label={t("Add another card")}
            title={t("Add another card")}
          />
        </div>
        {suggestions.length > 0 && (
          <PreferenceSelect compact label={t("Suggested names")} value={draft.trim()} options={suggestions} onChange={setDraft} />
        )}
      </div>
      {used.length > 0 && (
        <div className="rounded-xl border border-border-subtle bg-surface-app p-4">
          <h3 className="mb-3 text-lg font-semibold">{t("Your Cards ({count})", { count: used.length })}</h3>
          <ul className="space-y-3" aria-label={t("Cards")}>
            {used.map((name, index) => (
              <li key={name} className="flex min-h-12 items-center gap-2 rounded-xl border border-border-subtle bg-surface-raised ps-3 shadow-neumo">
                <CreditCard className="shrink-0 text-ink-secondary" size={16} aria-hidden />
                <bdi className="grow truncate">{name}</bdi>
                {index < existing.length ? <Check className="mx-3 shrink-0 text-ink-secondary" size={18} aria-hidden /> : (
                  <button
                    type="button"
                    className="grid size-11 shrink-0 place-items-center text-ink-secondary hover:text-ink-primary"
                    aria-label={t("Remove card {number}", { number: index + 1 })}
                    onClick={() => setNames(names.filter((n) => n !== name))}
                  >
                    <X size={18} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
