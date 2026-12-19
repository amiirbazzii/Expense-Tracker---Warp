import { useCallback, useState } from "react";
import { parseISO } from "date-fns";
import { transactionTimestamp } from "@/lib/transactionDates";
import { useToday } from "./useCalendarMonth";

// Only store fields the user has changed. The remaining values follow the
// local record, even if it arrives late or refreshes during an offline edit.
export function useTransactionDraft<T extends object>(
  id: string | undefined,
  fields: T,
  originalDate?: number,
) {
  const today = useToday();
  const [draft, setDraft] = useState<{
    id?: string;
    fields: Partial<T>;
    day?: Date;
  }>({ id, fields: {} });

  if (draft.id !== id) setDraft({ id, fields: {} });

  const setField = useCallback((key: string, value: unknown) => {
    setDraft((prev) => ({ ...prev, fields: { ...prev.fields, [key]: value } }));
  }, []);

  const handleDateChange = useCallback((value: string) => {
    const day = parseISO(value);
    if (Number.isFinite(day.getTime())) {
      setDraft((prev) => ({ ...prev, day }));
    }
  }, []);

  const resetForm = useCallback(() => setDraft({ id, fields: {} }), [id]);
  const form = {
    ...fields,
    ...draft.fields,
    date: draft.day ?? new Date(originalDate ?? today),
  };

  // Read the clock at submission, never when opening or resetting the form.
  const getTimestamp = () => transactionTimestamp(draft.day, originalDate);
  return { form, setField, handleDateChange, resetForm, getTimestamp };
}
