import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { io } from "socket.io-client";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL) || "https://microservices-mu.vercel.app/api";
const SOCKET_URL = (typeof process !== "undefined" && process.env.REACT_APP_SOCKET_URL) || "https://microservices-mu.vercel.app";
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef(user);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("cart");
    setUser(null);
    window.dispatchEvent(new CustomEvent("auth-change"));
  }, []);

  const syncFromStorage = useCallback(() => {
    const stored = localStorage.getItem("token");
    const storedUser = localStorage.getItem("user");
    if (stored && storedUser) {
      try { setUser(JSON.parse(storedUser)); } catch { setUser(null); }
    } else {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    syncFromStorage();
    setLoading(false);
    window.addEventListener("auth-change", syncFromStorage);
    return () => window.removeEventListener("auth-change", syncFromStorage);
  }, [syncFromStorage]);

  // Global fetch response interceptor for immediate blocked account logout
  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);
      if (response.status === 403) {
        try {
          const clone = response.clone();
          const data = await clone.json();
          if (data && data.isBlocked) {
            logout();
            alert("⚠️ Your account has been suspended/blocked by an administrator. You have been logged out.");
            window.location.href = "/login";
          }
        } catch {}
      }
      return response;
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, [logout]);

  // Real-time synchronization + silent profile sync for seller approval and block updates
  useEffect(() => {
    const uid = user?._id || user?.id;
    const token = localStorage.getItem("token");
    if (!uid || !token) return;

    let socket;
    try {
      socket = io(SOCKET_URL, {
        transports: ["polling"],
        reconnectionAttempts: 2,
        autoConnect: false
      });
      socket.connect();

      socket.on("user_blocked", (payload) => {
        if (payload?.userId === uid) {
          logout();
          alert("⚠️ Your account has been blocked by an administrator. You have been logged out.");
          window.location.href = "/login";
        }
      });

      socket.on("user_verified", (payload) => {
        if (payload?.userId === uid) {
          const updated = {
            ...(userRef.current || {}),
            isVerified: payload.isVerified,
            verificationStatus: payload.status
          };
          localStorage.setItem("user", JSON.stringify(updated));
          setUser(updated);
          window.dispatchEvent(new CustomEvent("auth-change"));
          window.dispatchEvent(new CustomEvent("user-change"));

          if (payload.isVerified) {
            alert("🎉 Your seller account has been verified and activated! You can now list and manage products.");
          } else {
            alert("⚠️ Your seller verification was rejected: " + (payload.reason || "Please contact administrator."));
          }
        }
      });

      socket.on("wallet_updated", (payload) => {
        if (payload?.userId === uid) {
          if (payload.walletBalance !== undefined) {
            const updated = {
              ...(userRef.current || {}),
              walletBalance: payload.walletBalance,
              ...(payload.vouchers ? { vouchers: payload.vouchers } : {})
            };
            localStorage.setItem("user", JSON.stringify(updated));
            setUser(updated);
            window.dispatchEvent(new CustomEvent("wallet-change"));
          }
        }
      });
    } catch (err) {
      console.warn("Auth socket error:", err);
    }

    // Silent background poll to immediately detect seller approval / status changes across lambdas
    const statusInterval = setInterval(async () => {
      try {
        const curToken = localStorage.getItem("token");
        if (!curToken) return;
        const res = await fetch(`${API}/users/profile`, {
          headers: { Authorization: "Bearer " + curToken }
        });
        const d = await res.json();
        if (res.ok && d.data) {
          const fresh = d.data;
          const curr = userRef.current;
          if (curr && (curr.isVerified !== fresh.isVerified || curr.isBlocked !== fresh.isBlocked || curr.walletBalance !== fresh.walletBalance)) {
            const updated = { ...curr, ...fresh };
            localStorage.setItem("user", JSON.stringify(updated));
            setUser(updated);
            window.dispatchEvent(new CustomEvent("auth-change"));
            window.dispatchEvent(new CustomEvent("user-change"));
          }
        }
      } catch (e) {}
    }, 2500);

    return () => {
      if (socket) socket.disconnect();
      clearInterval(statusInterval);
    };
  }, [user?._id, user?.id, logout]);

  const login = useCallback(async (email, password) => {
    const res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Login failed");
    const u = data.user || data.data?.user;
    localStorage.setItem("token", data.token || data.data?.token);
    localStorage.setItem("user", JSON.stringify(u));
    setUser(u);
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await fetch(`${API}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Registration failed");
    const u = data.user || data.data?.user;
    const t = data.token || data.data?.token;
    localStorage.setItem("token", t);
    localStorage.setItem("user", JSON.stringify(u));
    setUser(u);
    return data;
  }, []);

  const getToken = () => localStorage.getItem("token");

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, register, getToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};

export default AuthContext;
