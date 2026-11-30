import React, { createContext, useContext, useState, useEffect, useCallback } from "react";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL)
  || (typeof window !== "undefined" && window.location.hostname === "localhost" ? "http://localhost:5000/api" : "https://microservices-mu.vercel.app/api");
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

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

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("cart");
    setUser(null);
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
