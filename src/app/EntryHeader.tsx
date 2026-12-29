import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { HeaderRow } from "@/components/HeaderRow";
import { useI18n } from "@/i18n/useI18n";

export function EntryHeader({ title, right, onBack }: {
  title: string;
  right: React.ReactNode;
  onBack?: () => void;
}) {
  const { t } = useI18n();
  return (
    <HeaderRow
      left={
        <div className="flex items-center">
          {onBack ? (
            <button type="button" onClick={onBack} aria-label={t("Go back")}
              className="grid size-11 place-items-center rounded-full text-ink-secondary hover:bg-surface-hover hover:text-ink-primary">
              <ArrowLeft size={20} />
            </button>
          ) : (
            <div className="grid size-12 place-items-center">
              <Image src="/logo.webp" width={24} height={24} alt="" unoptimized />
            </div>
          )}
          <h1 className="text-xl font-bold text-ink-primary">{title}</h1>
        </div>
      }
      right={right}
    />
  );
}
