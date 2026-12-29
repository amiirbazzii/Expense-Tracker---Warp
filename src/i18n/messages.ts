import fa from "./fa.json";
import type { Locale } from "./language";

// English source messages double as statically checked dictionary keys.
type Message = keyof typeof fa;
export type Label = Exclude<Message, `${string}{${string}}${string}`>;
type Slots<S extends string> = S extends `${string}{${infer Key}}${infer Rest}` ? Key | Slots<Rest> : never;
type Values<K extends Message> = Record<Slots<K>, string | number>;

export function translator(language: Locale) {
  function t<K extends Message>(key: K, ...args: Slots<K> extends never ? [] : [Values<K>]): string {
    const message = language === "fa" ? fa[key] : key;
    const values: Record<string, string | number> | undefined = args[0];
    if (!values) return message;
    return message.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = values[name];
      return typeof value === "number" && language === "fa"
        ? value.toLocaleString("fa-IR", { useGrouping: false })
        : String(value);
    });
  }

  // Only for messages from validators or external services. Never run user
  // content (including category names) through the translation catalog.
  function errorText(
    message: string | null | undefined,
    fallback = t("Something went wrong. Please try again."),
  ) {
    if (!message) return fallback;
    if (language === "en") return message;
    return Object.hasOwn(fa, message) ? fa[message as Message] : fallback;
  }

  return { t, errorText };
}
