import type { PendingMutation } from "../types/local-storage";

/** Keep request ids, payloads and internal errors out of the settings screen. */
export function rejectionReason({ action, payload, lastError }: PendingMutation): string {
  const reason = lastError?.match(/ConvexError:\s*([^\n]+)/)?.[1] ?? lastError ?? "";
  if (/Insufficient funds for the transfer/i.test(reason)) {
    return "The recorded balance was too low. Retry now, even if the card balance is negative.";
  }
  if (/Cannot transfer funds to the same card/i.test(reason)) {
    return "The sending and receiving cards must be different.";
  }
  if (/cards? not found|Unresolved local reference (?:fromCardId|toCardId|cardId)/i.test(reason)) {
    return "A selected card is unavailable. Check your cards before retrying.";
  }
  if (/amount must be (?:a )?positive/i.test(reason)) {
    return "The amount must be greater than zero.";
  }
  if (/Invalid transfer fee/i.test(reason)) return "The fee must be zero or a positive amount.";
  if (/Invalid transfer date/i.test(reason)) return "The transfer date is invalid.";
  if (action === "transferFunds") {
    // Older builds saved only a generic production error. Avoid guessing
    // the cause or suggesting that a separately synced fee be entered again.
    if (payload?.fee === undefined && /Server Error/i.test(reason)) {
      return "An earlier version could block transfers when the recorded balance was low. Retry now. Any fee already saved will stay unchanged.";
    }
    return "The transfer could not sync. Retry here instead of recording it again.";
  }
  if (/not found|not authorized/i.test(reason)) {
    return "This item is no longer available to your account.";
  }
  if (/^[a-zA-Z][a-zA-Z '.,0-9-]{1,120}$/.test(reason) && reason !== "Server Error") {
    return reason;
  }
  return "This change could not sync. Retry in a moment.";
}
