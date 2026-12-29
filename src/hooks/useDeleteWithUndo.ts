import { useI18n } from "@/i18n/useI18n";
import { useState, useCallback } from "react";
import { RefundError } from "@/lib/refunds";
import { toast } from "sonner";

export function useDeleteWithUndo<T extends { _id: string }>(
  deleteFn: (id: string) => Promise<boolean>,
  label: string,
) {
  const { errorText, t } = useI18n();
  const [pendingDeletions, setPendingDeletions] = useState<string[]>([]);

  const deleteWithUndo = useCallback(
    (id: string) => {
      setPendingDeletions((prev) => [...prev, id]);

      // Sonner can notify dismissal after Undo or after the timer fires.
      // Only the first action should settle this deletion.
      let settled = false;
      const commit = async () => {
        if (settled) return;
        settled = true;
        try {
          await deleteFn(id);
        } catch (error) {
          toast.error(error instanceof RefundError ? errorText(error.message) : t("Failed to delete {label}.", { label: label.toLowerCase() }));
          setPendingDeletions((prev) => prev.filter((p) => p !== id));
        }
      };

      const toastId = toast.success(t("{label} deleted", { label }), {
        action: {
          label: t("Undo"),
          onClick: () => {
            if (settled) return;
            settled = true;
            setPendingDeletions((prev) => prev.filter((p) => p !== id));
            toast.dismiss(toastId);
          },
        },
        onAutoClose: commit,
        onDismiss: commit,
        duration: 5000,
      });
    },
    [deleteFn, label, t, errorText],
  );

  const filterPending = useCallback(
    (items: T[]) =>
      items.filter((item) => !pendingDeletions.includes(item._id)),
    [pendingDeletions],
  );

  return { pendingDeletions, deleteWithUndo, filterPending };
}
