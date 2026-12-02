"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Role = "student" | "faculty";

export interface AuthenticatedUser {
  id: string;
  email?: string;
  display_name: string;
  username?: string;
  usn?: string;
  bio?: string;
  branch?: string;
  semester?: number;
  avatar_url?: string;
  anonymous_alias?: string;
  role: Role;
  college: string;
  points: number;
  streak?: number;
}

interface RoleContextType {
  role: Role;
  user: AuthenticatedUser | null;
  authenticated: boolean;
  loading: boolean;
  setRole: (role: Role) => void;
  refreshAuth: () => Promise<AuthenticatedUser | null>;
  logout: () => Promise<void>;
}

const RoleContext = createContext<RoleContextType>({
  role: "student",
  user: null,
  authenticated: false,
  loading: true,
  setRole: () => {},
  refreshAuth: async () => null,
  logout: async () => {},
});

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [role, setRoleState] = useState<Role>("student");
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async (): Promise<AuthenticatedUser | null> => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const payload = json.data || json;
        if (payload?.authenticated && payload?.user) {
          const userRole: Role = payload.user.role === "faculty" ? "faculty" : "student";
          const nextUser: AuthenticatedUser = { ...payload.user, role: userRole };
          setUser(nextUser);
          setRoleState(userRole);
          setAuthenticated(true);
          return nextUser;
        }
        setUser(null);
        setAuthenticated(false);
        return null;
      }
      if (res.status === 401) {
        setUser(null);
        setAuthenticated(false);
      }
      return null;
    } catch {
      // Keep current session state on transient network hiccup
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
    const onAuthChanged = () => {
      refreshAuth();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshAuth();
      }
    };
    window.addEventListener("tuto:auth-changed", onAuthChanged);
    window.addEventListener("focus", onAuthChanged);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("tuto:auth-changed", onAuthChanged);
      window.removeEventListener("focus", onAuthChanged);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshAuth]);

  const setRole = useCallback(
    (next: Role) => {
      if (authenticated && user) {
        setRoleState(user.role);
        return;
      }
      setRoleState(next);
    },
    [authenticated, user]
  );

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } finally {
      setUser(null);
      setAuthenticated(false);
      setRoleState("student");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("tuto:auth-changed"));
      }
    }
  }, []);

  return (
    <RoleContext.Provider
      value={{ role, user, authenticated, loading, setRole, refreshAuth, logout }}
    >
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  return useContext(RoleContext);
}
