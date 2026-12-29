import { useI18n } from "@/i18n/useI18n";
import { motion } from "framer-motion";
import { Pencil, Trash2 } from "lucide-react";

interface ExpenseActionMenuProps {
  onEdit: () => void;
  onDelete: () => void;
}

export function ExpenseActionMenu({ onEdit, onDelete }: ExpenseActionMenuProps) {
  const { t } = useI18n();
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.1 }}
      className="absolute end-0 mt-2 w-48 bg-surface-raised border border-border-subtle rounded-md shadow-raised z-10 top-full"
      onClick={(e) => e.stopPropagation()} // Prevent card click from closing menu immediately
    >
      <div className="py-1">
        <button
          onClick={onEdit}
          className="flex items-center w-full px-4 py-2 text-sm text-ink-primary hover:bg-surface-hover gap-2"
        >
          <Pencil className="me-3 h-4 w-4" />
          {t("Edit")}
        </button>
        <button
          onClick={onDelete}
          className="flex items-center w-full px-4 py-2 text-sm text-danger-text hover:bg-surface-hover gap-2"
        >
          <Trash2 className="me-3 h-4 w-4" />
          {t("Delete")}
        </button>
      </div>
    </motion.div>
  );
}
