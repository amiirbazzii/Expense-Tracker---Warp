import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import { connectivity } from "@/lib/connectivity";
import { answer } from "./answer";

export const ANSWER_TIMEOUT_MS = 20_000;
export class ConnectionError extends Error {}

// Use cancellable HTTP for a question. A disconnected realtime client can
// queue an unsent action and deliver it after the user has already retried.
export async function requestAnswer(
  controller: AbortController,
  token: string,
  questionId: string,
  question: string,
  turns: Parameters<typeof answer>[1],
  data: Parameters<typeof answer>[2],
  settings: Parameters<typeof answer>[3],
) {
  if (!connectivity.isOnline) throw new ConnectionError();
  const { signal } = controller;
  const client = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!, {
    fetch: (url, options) => fetch(url, { ...options, signal }),
  });
  // One deadline covers both AI stages, including reading the response bodies.
  const timeout = setTimeout(() => controller.abort(), ANSWER_TIMEOUT_MS);
  const unsubscribe = connectivity.subscribe((online) => {
    if (!online) controller.abort();
  });
  try {
    return await answer(question, turns, data, settings, async (args) => {
      if (signal.aborted) throw new ConnectionError();
      try {
        return await client.action(api.askAI.parse, { ...args, token, questionId });
      } catch (error) {
        if (signal.aborted || error instanceof TypeError) throw new ConnectionError();
        throw error;
      }
    });
  } finally {
    clearTimeout(timeout);
    unsubscribe();
  }
}
