"use client";

import { useI18n } from "@/i18n/useI18n";
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Archive, ArchiveRestore, Trash2, Tag, ChevronDown, ChevronUp } from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import { localDataStore, type CategoryDoc } from "@/lib/store/LocalDataStore";
import { toast } from "sonner";

interface CategoryManagementSheetProps {
  open: boolean;
  onClose: () => void;
  type: "expense" | "income";
}

export function CategoryManagementSheet({
  open,
  onClose,
  type,
}: CategoryManagementSheetProps) {
  const { t } = useI18n();
  const [allCategories, setAllCategories] = useState<CategoryDoc[]>([]);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const loadAllCategories = useCallback(async () => {
    const cats = await localDataStore.getAllCategories();
    setAllCategories(cats.filter((c) => c.type === type));
  }, [type]);

  useEffect(() => {
    if (open) {
      loadAllCategories();
    }
  }, [open, loadAllCategories]);

  const active = allCategories.filter((c) => c.isArchived !== true);
  const archived = allCategories.filter((c) => c.isArchived === true);

  const handleArchive = async (cat: CategoryDoc) => {
    try {
      const usageCount = localDataStore.getCategoryUsageCount(cat.name, type);
      if (!cat.isArchived && usageCount > 0) {
        toast(t(`Archived "{name}". It will remain in {count} transaction(s) but won't appear in new entries.`, { name: cat.name, count: usageCount }));
      }
      if (cat.isArchived) {
        await localDataStore.unarchiveCategory(cat._id);
        toast.success(t('Unarchived "{name}"', { name: cat.name }));
      } else {
        await localDataStore.archiveCategory(cat._id);
        toast.success(t('Archived "{name}"', { name: cat.name }));
      }
      loadAllCategories();
    } catch (e) {
      toast.error(t("Failed to update category."));
      console.error(e);
    }
  };

  const handleDelete = async (cat: CategoryDoc) => {
    try {
      await localDataStore.deleteCategory(cat._id);
      toast.success(t('Deleted "{name}"', { name: cat.name }));
      loadAllCategories();
    } catch (e) {
      toast.error(t("Failed to delete category."));
      console.error(e);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={type === "expense" ? t("Expense Categories") : t("Income Categories")}
    >
      <div className="space-y-1">
        {active.length === 0 && archived.length === 0 && (
          <p className="text-center text-sm text-ink-secondary py-8">
            {t("No categories yet. They are created automatically when you add transactions.")}
          </p>
        )}

        {active.map((cat) => (
          <CategoryRow
            key={cat._id}
            category={cat}
            type={type}
            onArchive={() => handleArchive(cat)}
            onDelete={() => handleDelete(cat)}
          />
        ))}

        {archived.length > 0 && (
          <div className="mt-3">
            <button
              onClick={() => setArchivedOpen(!archivedOpen)}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-ink-secondary hover:text-ink-primary rounded-lg hover:bg-surface-hover transition-colors"
            >
              <span>{t("Archived ({count})", { count: archived.length })}</span>
              {archivedOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            <AnimatePresence initial={false}>
              {archivedOpen && (
                <motion.div
                  key="archived-content"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  {archived.map((cat) => (
                    <CategoryRow
                      key={cat._id}
                      category={cat}
                      type={type}
                      onArchive={() => handleArchive(cat)}
                      onDelete={() => handleDelete(cat)}
                    />
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

function CategoryRow({
  category,
  type,
  onArchive,
  onDelete,
}: {
  category: CategoryDoc;
  type: "expense" | "income";
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const usageCount = localDataStore.getCategoryUsageCount(category.name, type);
  const canDelete = usageCount === 0 && category.isArchived !== true;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.15 }}
      className={`flex items-center gap-3 px-3 py-3 rounded-xl transition-colors ${
        category.isArchived ? "opacity-60" : ""
      }`}
    >
      <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-surface-sunken shrink-0">
        <Tag size={16} className="text-ink-secondary" />
      </div>

      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium text-ink-primary truncate block">
          {category.name}
        </span>
        {usageCount > 0 && (
          <span className="text-xs text-ink-tertiary">
            {t(usageCount === 1 ? "Used in {count} transaction" : "Used in {count} transactions", { count: usageCount })}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onArchive}
          className="p-2 rounded-lg text-ink-secondary hover:text-sync-syncing hover:bg-surface-hover transition-colors"
          aria-label={category.isArchived ? t("Unarchive") : t("Archive")}
          title={category.isArchived ? t("Unarchive") : t("Archive")}
        >
          {category.isArchived ? (
            <ArchiveRestore size={16} />
          ) : (
            <Archive size={16} />
          )}
        </button>

        {canDelete && (
          <button
            onClick={onDelete}
            className="p-2 rounded-lg text-ink-secondary hover:text-danger-text hover:bg-surface-hover transition-colors"
            aria-label={t("Delete")}
            title={t("Delete (not used in any transactions)")}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </motion.div>
  );
}
