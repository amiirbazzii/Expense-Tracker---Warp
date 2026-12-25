"use client";
import { reportExpenses } from "@/lib/refunds";
import { MAX_INPUT } from "../../../convex/aiLimits";
import AnswerText from "./AnswerText";
import styles from "./chat.module.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, BotMessageSquare, History, Plus } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../../convex/_generated/api";
import AppHeader from "@/components/AppHeader";
import { BottomSheet } from "@/components/BottomSheet";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/contexts/SettingsContext";
import { useLocalData } from "@/hooks/useLocalData";
import { dataStore, idbReady } from "@/lib/storage/idb";
import { pendingTurns, type Chat } from "@/features/ask-ai/answer";
import { ConnectionError, requestAnswer } from "@/features/ask-ai/request";

export default function Page() {
  const { user, token } = useAuth();
  return (
    user && token && (
      <Conversation key={user._id} owner={user._id} token={token} />
    )
  );
}

function time(at: number) {
  return (
    <time className="block mt-1 text-xs opacity-60">
      {new Date(at).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })}
    </time>
  );
}

function Conversation({ owner, token }: { owner: string; token: string }) {
  const { settings, isLoading: loadingSettings } = useSettings();
  const data = useLocalData();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const save = useMutation(api.askAI.save);
  const recent = useQuery(api.askAI.recent, { token });
  const [history, setHistory] = useState<Chat[]>([]);
  const [active, setActive] = useState<Chat>();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<Chat["turns"][number]>();
  const [error, setError] = useState("");
  const [failedQuestion, setFailedQuestion] = useState("");
  const composer = useRef<HTMLInputElement>(null);
  const chatView = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const view = chatView.current;
    const messages = list.current;
    if (!viewport || !view || !messages) return;

    // Mobile keyboards can shrink and pan the visible area without resizing 100dvh.
    const fitChat = () => {
      const atEnd =
        messages.scrollHeight - messages.scrollTop - messages.clientHeight <= 2;
      const zoomed = viewport.scale !== 1;
      view.style.top = zoomed ? "" : `${viewport.offsetTop}px`;
      view.style.height = zoomed ? "" : `${viewport.height}px`;
      if (atEnd) messages.scrollTop = messages.scrollHeight;
    };
    fitChat();
    viewport.addEventListener("resize", fitChat);
    viewport.addEventListener("scroll", fitChat);
    return () => {
      viewport.removeEventListener("resize", fitChat);
      viewport.removeEventListener("scroll", fitChat);
    };
  }, []);
  const key = "ask-ai:" + owner;
  useEffect(() => {
    let mounted = true;
    async function restore() {
      await idbReady;
      const local = (await dataStore.getItem<Chat[]>(key)) ?? [];
      if (!mounted) return;
      const merged = new Map(local.map((c) => [c.chatId, c]));
      for (const { chatId, turns, updatedAt } of recent ?? []) {
        const old = merged.get(chatId);
        if (!old || old.updatedAt < updatedAt) {
          // A sync acknowledgement must not erase the device's last query.
          const last = old?.turns.at(-1);
          const saved = turns.at(-1);
          const keep =
            last?.selection &&
            saved?.sent === last.sent &&
            saved.answer === last.answer &&
            saved.question === last.question;
          merged.set(chatId, {
            chatId,
            updatedAt,
            turns: keep ? [...turns.slice(0, -1), last] : turns,
          });
        }
      }
      const sorted = [...merged.values()].sort(
        (a, b) => b.updatedAt - a.updatedAt,
      );
      setHistory(sorted);
      if (recent) await dataStore.setItem(key, sorted);
    }
    restore().catch(() => setError("Could not load local history."));
    return () => {
      mounted = false;
    };
  }, [key, recent]);
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [active, sending, error]);
  function select(chat?: Chat) {
    request.current = null;
    setActive(chat);
    setDraft("");
    setFailedQuestion("");
    setOpen(false);
    setError("");
  }
  async function send() {
    const question = draft.trim();
    if (!question || sending || loadingSettings || data.isLoading) return;
    composer.current?.focus({ preventScroll: true });
    const fa = /[\u0600-\u06ff]/.test(question) || settings?.language === "fa";
    const controller = new AbortController();
    request.current = controller;
    const sent = Date.now();
    setSending({ question, sent, received: 0, pending: false, answer: "" });
    setDraft("");
    setFailedQuestion("");
    setError("");
    const turns = active?.turns ?? [];
    const chatId = active?.chatId ?? crypto.randomUUID();
    const questionId = chatId + ":" + (pendingTurns(turns)[0]?.sent ?? sent);
    try {
      const result = await requestAnswer(
        controller,
        token,
        questionId,
        question,
        turns,
        { ...data, expenses: reportExpenses(data.expenses) },
        settings ?? { currency: "USD", calendar: "gregorian" },
      );
      // Keep just the latest selection locally. Only plain turns sync to Convex.
      const turn = { question, sent, received: Date.now(), ...result };
      const synced = [...turns, turn].map(
        ({ question, answer, sent, received, pending }) => ({
          question, answer, sent, received, pending,
        }),
      );
      const chat: Chat = {
        chatId,
        updatedAt: Date.now(),
        turns: [...synced.slice(0, -1), turn],
      };
      setActive(chat);
      const next = [chat, ...history.filter((c) => c.chatId !== chat.chatId)];
      setHistory(next);
      // Neither local persistence nor server sync should delay the next send.
      void idbReady.then(() => dataStore.setItem(key, next)).catch(() => {
        if (request.current === controller) setError("Could not save on this device.");
      });
      void save({ token, chatId: chat.chatId, turns: synced }).catch(() => {
        if (request.current === controller) {
          setError(fa ? "گفت‌وگو با سرور همگام نشد." : "Could not sync this chat.");
        }
      });
    } catch (e) {
      // Keep a new draft intact if the previous request failed while typing.
      if (composer.current?.value.trim()) setFailedQuestion(question);
      else setDraft(draft);
      if (e instanceof ConnectionError) {
        setError(fa
          ? "اتصال اینترنت ضعیف یا قطع شده و هوش مصنوعی نتوانست به پیامت پاسخ بدهد. اتصال را بررسی کن و پیام را دوباره بفرست."
          : "Your internet connection is weak or offline. Ask AI couldn’t answer your message. Check your connection and send it again.");
        return;
      }
      if (e instanceof ConvexError && e.data?.code === "HOURLY_LIMIT") {
        const retry = new Date(e.data.retryAt).toLocaleTimeString("en-GB");
        setError(
          fa
            ? "سقف ۱۰ سؤال در ۶۰ دقیقه پر شده. از ساعت " +
                retry +
                " دوباره امتحان کن."
            : "You’ve reached 10 questions in 60 minutes. Try again at " +
                retry +
                ".",
        );
        return;
      }
      setError(
        e instanceof ConvexError &&
          (e.data === "OPENROUTER_API_KEY" || e.data === "OpenRouter 401")
          ? "Check OPENROUTER_API_KEY in Convex to enable Ask AI."
          : fa ? "هوش مصنوعی نتوانست پاسخ بدهد. دوباره امتحان کن." : "Ask AI couldn’t answer. Please try again.",
      );
    } finally {
      setSending(undefined);
    }
  }
  // Replace the pending turn as soon as its answer arrives.
  const turns = active?.turns ?? [];
  const visibleTurns =
    sending && turns.at(-1)?.sent !== sending.sent
      ? [...turns, sending]
      : turns;
  const clarifying = active?.turns.at(-1)?.pending;
  const persian = settings?.language === "fa" || /[\u0600-\u06ff]/.test(active?.turns.at(-1)?.question ?? "");
  const ready =
    !!draft.trim() && !sending && !loadingSettings && !data.isLoading;
  return (
    <main
      ref={chatView}
      className={`${styles.viewport} flex flex-col pt-[69px] bg-surface-app text-ink-primary`}
      dir="ltr"
    >
      <AppHeader
        title="Ask AI"
        right={
          <div className="flex">
            <button
              className="grid place-items-center size-11"
              disabled={!!sending}
              aria-label="Chat history"
              onClick={() => setOpen(true)}
            >
              <History size={21} />
            </button>
            <button
              className="grid place-items-center size-11"
              disabled={!!sending}
              aria-label="New chat"
              onClick={() => select()}
            >
              <Plus size={23} />
            </button>
          </div>
        }
      />
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{
          backgroundImage:
            "radial-gradient(color-mix(in srgb,var(--ink-primary) 6%,transparent) 0.8px, transparent 1px)",
          backgroundSize: "11px 11px",
        }}
      >
        <div
          role="log"
          className="max-w-md mx-auto px-4 py-7 space-y-8 text-sm leading-5 break-words"
        >
          {!active && !sending && (
            <div className="pt-[22vh] text-center space-y-3">
              <BotMessageSquare className="mx-auto" size={28} />
              <h2 className="font-bold text-lg">Ask AI</h2>
              {(persian ? [
                "این ماه نسبت به ماه قبل چقدر بیشتر خرج کردم؟",
                "اگه این ماه هزینه رستورانم رو نصف کنم چقدر پس‌انداز می‌کنم؟",
              ] : [
                "How did my spending change this month vs last month?",
                "What if I halved my restaurant spending this month?",
              ]).map(example => (
                <button
                  key={example}
                  dir="auto"
                  className="block mx-auto border border-border-subtle rounded-lg bg-surface-raised px-4 py-3"
                  onClick={() => setDraft(example)}
                >
                  {example}
                </button>
              ))}
            </div>
          )}
          {visibleTurns.map((t) => (
            <div key={t.sent} className={`space-y-8 ${styles.arrive}`}>
              <div className="ml-auto w-fit max-w-[77%] bg-[#121212] text-white rounded px-4 pt-4 pb-2">
                <p dir="auto">{t.question}</p>
                {time(t.sent)}
              </div>
              <div className="border-l border-dashed border-border-default pl-4 max-w-[85%] space-y-2">
                <div className="flex gap-1.5 items-center text-xs font-bold">
                  <BotMessageSquare size={16} />
                  {t.pending ? (/[\u0600-\u06ff]/.test(t.answer) ? "یه سؤال کوتاه" : "Quick question") : "AI Answer"}
                </div>
                {t.received ? (
                  <>
                    <div className={styles.arrive}>
                      {t.pending ? (
                        <p dir="auto" className="whitespace-pre-line">{t.answer}</p>
                      ) : (
                        <AnswerText answer={t.answer} />
                      )}
                    </div>
                    {time(t.received)}
                  </>
                ) : (
                  <div role="status" className={styles.typing}>
                    <span className="sr-only">Thinking…</span>
                    <i />
                    <i />
                    <i />
                  </div>
                )}
              </div>
            </div>
          ))}
          {failedQuestion && <p dir="auto">{failedQuestion}</p>}
          {error && (
            <p role="alert" dir="auto" className="text-danger-text">
              {error}
            </p>
          )}
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="shrink-0 border-t border-border-subtle bg-surface-app pb-[max(12px,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center max-w-md mx-auto pl-6 pr-3 py-1">
          <input
            ref={composer}
            dir="auto"
            aria-label="Message"
            enterKeyHint="send"
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              void send();
            }}
            value={draft}
            maxLength={MAX_INPUT}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_INPUT))}
            placeholder={clarifying ? (persian ? "جوابت رو اینجا بنویس…" : "Reply to clarify…") : (persian ? "سؤالت رو بنویس…" : "Type a message . . .")}
            className="flex-1 min-w-0 bg-transparent text-base font-semibold placeholder:font-normal placeholder:text-ink-disabled outline-none py-3"
          />
          {draft.length >= MAX_INPUT - 50 && (
            <span
              aria-live="polite"
              className="text-xs tabular-nums text-ink-secondary"
            >
              {draft.length}/{MAX_INPUT}
            </span>
          )}
          <button
            aria-label="Send"
            type="submit"
            onPointerDown={(e) => {
              // Keep the keyboard attached to the input through the tap.
              if (document.activeElement === composer.current) e.preventDefault();
            }}
            disabled={!ready}
            className={`size-11 grid place-items-center disabled:text-ink-disabled ${styles.send}`}
          >
            <ArrowUpRight size={23} />
          </button>
        </div>
      </form>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Chat history"
      >
        <div className="max-h-[55dvh] overflow-y-auto">
          {!history.length && (
            <p className="py-4 text-ink-secondary">No conversations yet</p>
          )}
          {history.map((c) => (
            <button
              key={c.chatId}
              onClick={() => select(c)}
              className="w-full text-left border-b border-border-subtle py-3"
            >
              <span dir="auto" className="block truncate">
                {c.turns[0].question}
              </span>
              <span className="text-xs text-ink-secondary">
                {new Date(c.updatedAt).toLocaleDateString()} ·{" "}
                {recent?.some((r) => r.chatId === c.chatId)
                  ? "Synced"
                  : "On this device"}
              </span>
            </button>
          ))}
        </div>
      </BottomSheet>
    </main>
  );
}
