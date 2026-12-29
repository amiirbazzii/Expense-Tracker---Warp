"use client";

import { useI18n } from "@/i18n/useI18n";
import { LanguageSelect } from "@/components/LanguageSelect";

import { useState, useEffect, Suspense } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { ConvexError } from "convex/values";
import { motion } from "framer-motion";
import { toast } from "sonner";
import Link from "next/link";
import { Shield, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { RECOVERY_CODE_KEY } from "@/lib/recoveryCodeHandoff";

function ResetPasswordForm() {
  const { errorText, t } = useI18n();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");

  const router = useRouter();

  const resetPasswordMutation = useMutation(api.auth.resetPasswordWithRecoveryCode);

  useEffect(() => {
    // The code is handed over in sessionStorage by /forgot-password, so it
    // never appears in the URL, history, or referrer headers.
    const storedCode = sessionStorage.getItem(RECOVERY_CODE_KEY);

    if (storedCode) {
      setRecoveryCode(storedCode);
    } else {
      router.push("/forgot-password");
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newPassword.trim() || !confirmPassword.trim()) {
      toast.error(t("Please fill in all password fields."));
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error(t("Passwords do not match."));
      return;
    }

    if (newPassword.length < 6) {
      toast.error(t("Password must be at least 6 characters long."));
      return;
    }

    if (!recoveryCode) {
      toast.error(t("Recovery code is missing."));
      return;
    }

    setIsLoading(true);
    try {
      const result = await resetPasswordMutation({ 
        recoveryCode,
        newPassword 
      });
      
      toast.success(t("Password reset successfully! Logging you in..."));

      // The code is single-use server-side; drop our copy too.
      sessionStorage.removeItem(RECOVERY_CODE_KEY);

      // Store the new token and redirect
      localStorage.setItem("auth-token", result.token);
      router.push("/add");
    } catch (error: unknown) {
      const message = error instanceof ConvexError 
        ? (error.data as { message: string }).message 
        : error instanceof Error 
        ? error.message 
        : "Failed to reset password. Please try again.";
      toast.error(errorText(message));
      
      // If recovery code is invalid, redirect back to forgot password
      if (message.toLowerCase().includes("invalid recovery code")) {
        sessionStorage.removeItem(RECOVERY_CODE_KEY);
        setTimeout(() => router.push("/forgot-password"), 2000);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (!recoveryCode) {
    return (
      <div className="min-h-screen bg-surface-page flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-accent border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"></div>
          <div className="mt-4 text-lg font-medium text-ink-primary">{t("Redirecting...")}</div>
          <div className="mt-2 text-sm text-ink-secondary">{t("Taking you to the forgot password page")}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-page flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full space-y-8"
      >
        <LanguageSelect compact />
        <div className="text-center">
          <Shield className="mx-auto mb-4 text-sync-synced" size={48} />
          <h2 className="text-3xl font-extrabold text-ink-primary">
            {t("Reset Password")}
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">
            {t("Set your new password")}
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label htmlFor="newPassword" className="block text-sm font-medium text-ink-primary mb-2">
                {t("New Password")}
              </label>
              <div className="relative">
                <input
                  id="newPassword"
                  name="newPassword"
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder={t("Enter new password (at least 6 characters)")}
                  className="appearance-none rounded-md relative block w-full px-3 py-2 pe-10 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent sm:text-sm"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={isLoading}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 end-0 pe-3 flex items-center"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5 text-ink-tertiary" />
                  ) : (
                    <Eye className="h-5 w-5 text-ink-tertiary" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-ink-primary mb-2">
                {t("Confirm Password")}
              </label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  placeholder={t("Confirm new password")}
                  className="appearance-none rounded-md relative block w-full px-3 py-2 pe-10 border border-border-default placeholder-ink-tertiary text-ink-primary bg-surface-raised focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent sm:text-sm"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 end-0 pe-3 flex items-center"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-5 w-5 text-ink-tertiary" />
                  ) : (
                    <Eye className="h-5 w-5 text-ink-tertiary" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex justify-center items-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-accent-foreground bg-accent hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-accent disabled:opacity-50 min-h-[44px] cursor-pointer"
            >
              {isLoading ? t("Resetting Password...") : t("Reset Password")}
            </button>
          </div>
        </form>

        <div className="text-center">
          <Link
            href="/forgot-password"
            className="inline-flex items-center space-x-2 font-medium text-ink-link hover:text-ink-link-hover text-sm"
          >
            <ArrowLeft size={16} />
            <span>{t("Back to Recovery Code")}</span>
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

export default function ResetPasswordPage() {
  const { t } = useI18n();
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-surface-page flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-accent border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"></div>
          <div className="mt-4 text-lg font-medium text-ink-primary">{t("Loading...")}</div>
          <div className="mt-2 text-sm text-ink-secondary">{t("Preparing password reset")}</div>
        </div>
      </div>
    }>
      <ResetPasswordForm />
    </Suspense>
  );
}