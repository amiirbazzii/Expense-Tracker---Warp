"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { offlineTokenManager } from "@/lib/auth/OfflineTokenManager";
import { clearLocalUserData } from "@/lib/localDataReset";
import { syncEngine } from "@/lib/sync/SyncEngine";
import { connectivity } from "@/lib/connectivity";
import { rememberStep } from "@/lib/onboarding";

interface User {
  _id: string;
  username: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loading: boolean;
  isOfflineMode: boolean;
  offlineGracePeriodWarning: string | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [initialLoad, setInitialLoad] = useState(true);
  const [endingSession, setEndingSession] = useState(false);
  const [validationTimedOut, setValidationTimedOut] = useState(false);
  const [offlineGracePeriodWarning, setOfflineGracePeriodWarning] = useState<string | null>(null);
  const [offlineUser, setOfflineUser] = useState<User | null>(null);

  const isOnline = useOnlineStatus();

  const loginMutation = useMutation(api.auth.login);
  const registerMutation = useMutation(api.auth.register);
  const logoutMutation = useMutation(api.auth.logout);

  const user = useQuery(api.auth.getCurrentUser, token ? { token } : "skip");

  // Initialize: Check for offline token first, then online validation
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        // Step 1: Check for offline token immediately
        const validation = await offlineTokenManager.validateToken();
        
        if (validation.isValid && validation.token) {
          // We have a valid offline token - login instantly
          const decryptedToken = await offlineTokenManager.getDecryptedAuthToken();
          if (decryptedToken) {
            setToken(decryptedToken);
            
            // Set offline user info immediately
            setOfflineUser({
              _id: validation.token.userId,
              username: validation.token.username
            });
            
            // Check if in grace period
            if (validation.isInGracePeriod) {
              setOfflineGracePeriodWarning(
                `You're in offline mode. Please reconnect soon to verify your account.`
              );
            }
            
            console.log('Offline login successful - instant access granted');
          }
        } else if (validation.token && !(await connectivity.verify())) {
          // The offline token has passed its expiry and grace period and the
          // server cannot be reached to re-validate (probe-verified: a
          // connected-but-dead network must not count as online). Falling
          // back to the raw session token here left the app "signed in" with
          // no user object, so every screen rendered empty. Require a sign-in
          // instead; local data and the pending queue stay on disk for that
          // same account.
          console.log('Offline token expired and no connectivity - sign-in required');
        } else {
          // No valid offline token - check localStorage for backward compatibility
          const savedToken = localStorage.getItem("auth-token");
          if (savedToken) {
            setToken(savedToken);
          }
        }
      } catch (error) {
        console.error('Failed to initialize offline auth:', error);
        // Fallback to localStorage
        const savedToken = localStorage.getItem("auth-token");
        if (savedToken) {
          setToken(savedToken);
        }
      } finally {
        setInitialLoad(false);
      }
    };

    initializeAuth();
  }, []);

  // Convex re-renders this provider when validation settles. A valid local
  // identity can open IndexedDB immediately, even on a stalled connection.
  useEffect(() => {
    if (initialLoad || endingSession || !token) return;
    if (user === null) {
      // An explicit rejection ends the session, but preserves unsent work.
      localStorage.removeItem("auth-token");
      let cancelled = false;
      void offlineTokenManager.clearToken().then(() => {
        if (cancelled) return;
        setToken(null);
        setOfflineUser(null);
        setValidationTimedOut(false);
      });
      return () => { cancelled = true; };
    }
    if (!isOnline) return;
    if (user === undefined) {
      const timer = setTimeout(() => setValidationTimedOut(true), 2000);
      return () => clearTimeout(timer);
    }

    localStorage.setItem("cached-user-id", user._id);
    void offlineTokenManager.updateLastValidated()
      .then(() => offlineTokenManager.refreshToken())
      .then(() => {
        setValidationTimedOut(false);
        setOfflineGracePeriodWarning(null);
      })
      .catch(console.error);
  }, [token, user, initialLoad, endingSession, isOnline]);

  const login = async (username: string, password: string) => {
    try {
      const result = await loginMutation({ username, password });
      setToken(result.token);
      localStorage.setItem("auth-token", result.token);
      
      // Save offline token for future offline access
      // We'll get the user ID from the query after login
      const tempUserId = result.userId || 'temp_user';
      await offlineTokenManager.saveToken(tempUserId, username, result.token);
      
      setValidationTimedOut(false);
      setOfflineGracePeriodWarning(null);
    } catch (error) {
      throw error;
    }
  };

  const register = async (username: string, password: string) => {
    try {
      const result = await registerMutation({ username, password });
      rememberStep(result.userId, "preferences");
      setOfflineUser({ _id: result.userId, username });
      setToken(result.token);
      localStorage.setItem("auth-token", result.token);
      
      // Save offline token
      const tempUserId = result.userId || 'temp_user';
      await offlineTokenManager.saveToken(tempUserId, username, result.token);
      
      setValidationTimedOut(false);
      setOfflineGracePeriodWarning(null);
    } catch (error) {
      throw error;
    }
  };

  const logout = async () => {
    // A document redirect to the cached login page would interrupt the wipe.
    setEndingSession(true);
    try {
      await endSession();
    } finally {
      setEndingSession(false);
    }
  };

  const endSession = async () => {
    // Revoke the session on the server when it can be reached. The Convex
    // client queues mutations while disconnected and the promise never settles,
    // so awaiting it offline (or on a stalled connection) hung the sign-out
    // forever with no feedback. Offline, skip the call: the local session is
    // cleared below and the token is rotated by the next sign-in anyway.
    if (token && connectivity.isOnline) {
      try {
        await Promise.race([
          logoutMutation({ token }),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } catch (error) {
        console.error("Logout error:", error);
      }
    }
    setToken(null);
    localStorage.removeItem("auth-token");
    localStorage.removeItem("cached-user-id");
    await offlineTokenManager.clearToken();
    // Drop the locally cached financial data too — it is not scoped per user,
    // so leaving it behind exposes it to the next account signed in on this
    // device. This is the one place the pending queue is wiped: an explicit
    // sign-out. A rejected/expired token only pauses sync (OfflineFirstWrapper).
    await syncEngine.clearAndStop();
    await clearLocalUserData();
    setValidationTimedOut(false);
    setOfflineGracePeriodWarning(null);
    setOfflineUser(null);
  };

  const rejected = !!token && user === null;
  const isOfflineMode = !!token && (!isOnline || (user === undefined && validationTimedOut));
  const effectiveUser = token && user === undefined ? offlineUser : user ?? null;
  // Legacy sessions with only a raw token still need the server to identify
  // the account. Never use another account's local data for those sessions.
  const loading = initialLoad || endingSession || rejected || Boolean(token && !effectiveUser && !isOfflineMode);

  return (
    <AuthContext.Provider
      value={{
        user: effectiveUser,
        token: rejected ? null : token,
        login,
        register,
        logout,
        loading,
        isOfflineMode,
        offlineGracePeriodWarning,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
