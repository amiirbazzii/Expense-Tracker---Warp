"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole, UserRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { LanguageSelect } from "@/components/LanguageSelect";
import { Tabs } from "@/components/Tabs";
import { useI18n } from "@/i18n/useI18n";
import { EntryHeader } from "./EntryHeader";

interface EntryProps {
  registering?: boolean;
  submitting: boolean;
  onSubmit: (username: string, password: string, confirmation: string) => void;
}

export function AccountEntry({ registering, submitting, onSubmit }: EntryProps) {
  const { t } = useI18n();
  const router = useRouter();
  const { loading } = useAuth();
  const online = useOnlineStatus();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const active = registering ? "register" : "login";
  const passwordHint = registering ? t("Use at least 6 characters.") : undefined;

  return (
    <main className="min-h-screen bg-surface-page text-ink-primary">
      <EntryHeader title={t("Spendly")} right={<LanguageSelect compact />} />
      <div className="mx-auto max-w-lg pt-[68px] pb-8">
        <Tabs
          tabs={[
            { id: "login", label: t("Sign in") },
            { id: "register", label: t("Create account") },
          ]}
          activeTab={active}
          onChange={(id) => {
            if (id !== active && !submitting) router.replace(id === "register" ? "/register" : "/login");
          }}
        />
        <div className="px-4">
          <h2 className="text-2xl font-medium">
            {registering ? t("Create your account") : t("Sign in to Spendly")}
          </h2>
          <p className="mt-1 mb-4 text-sm font-light leading-5 text-ink-secondary">
            {registering ? t("Next, you’ll choose your currency and calendar.") : t("Track your income and expenses, even offline.")}
          </p>
          {/* Keep fields disabled until the local session check finishes. */}
          <form method="post" className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            if (!loading && !submitting) onSubmit(username, password, confirmation);
          }}>
            <fieldset disabled={loading || submitting} className="space-y-4">
              <Input
                type="text" name="username" id="username" icon={UserRound}
                autoComplete="username" autoCapitalize="none" required
                placeholder={t("Username")} aria-label={t("Username")}
                value={username} onChange={(event) => setUsername(event.target.value)}
              />
              <Input
                type="password" name="password" id="password" icon={LockKeyhole}
                autoComplete={registering ? "new-password" : "current-password"} required
                placeholder={t("Password")}
                aria-label={t("Password")}
                helperText={passwordHint} aria-description={passwordHint}
                value={password} onChange={(event) => setPassword(event.target.value)}
              />
              {registering && (
                <Input
                  type="password" name="confirmPassword" id="confirmPassword" icon={LockKeyhole}
                  autoComplete="new-password" required
                  placeholder={t("Confirm Password")} aria-label={t("Confirm Password")}
                  value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
                />
              )}
            </fieldset>
            {!loading && !online && (
              <p className="text-sm text-ink-secondary" role="status">{t("Connect to the internet to sign in or create an account.")}</p>
            )}
            <Button type="submit" className="w-full" disabled={loading} loading={submitting}>
              {registering ? t("Create account") : t("Sign in")}
            </Button>
          </form>
          {!registering && (
            <Link href="/forgot-password" className="mt-3 flex min-h-11 items-center justify-center text-sm font-medium text-ink-link hover:text-ink-link-hover">
              {t("Forgot Password?")}
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
