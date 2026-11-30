import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./auth.css";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL) || "https://microservices-mu.vercel.app/api";

// Reusable client-side image compression to base64 Data URL
function compressImageFile(file, maxWidth = 500, maxHeight = 500, quality = 0.8) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(event.target.result);
    };
    reader.onerror = () => resolve("");
  });
}

export default function AuthApp({ page = "login" }) {
  const [view, setView] = useState(page);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Role toggle for registration
  const [role, setRole] = useState("customer");

  // Login
  const [loginData, setLoginData] = useState({ email: "", password: "" });

  // Register
  const [regData, setRegData] = useState({
    name: "", email: "", password: "", confirmPassword: "",
    profileImage: "", gstn: "", adminCode: ""
  });

  // Forgot password
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetData, setResetData] = useState({ token: "", newPassword: "", confirmNew: "" });
  const [forgotStep, setForgotStep] = useState("email"); // email | token | done

  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginData),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Login failed");
      const user = data.user || data.data?.user;
      const token = data.token || data.data?.token;
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));
      window.dispatchEvent(new Event("auth-change"));
      if (user.isBlocked) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        throw new Error("Your account has been blocked by admin.");
      }
      navigate("/products");
    } catch (err) {
      setError(err.message);
    } finally { setLoading(false); }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (regData.password !== regData.confirmPassword) { setError("Passwords do not match"); return; }
    if (role === "seller" && !regData.gstn.trim()) { setError("GSTN number is required for sellers"); return; }
    if (role === "admin" && regData.adminCode !== "ADMIN2026") { setError("Invalid admin registration code"); return; }
    setError(""); setLoading(true);
    try {
      const payload = {
        name: regData.name, email: regData.email, password: regData.password,
        role, profileImage: regData.profileImage || "",
      };
      if (role === "seller") payload.gstn = regData.gstn;
      const res = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Registration failed");
      const user = data.user || data.data?.user;
      const token = data.token || data.data?.token;
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));
      window.dispatchEvent(new Event("auth-change"));
      if (role === "seller") {
        setSuccess("Account created! Your seller account is pending admin verification.");
        setTimeout(() => navigate("/products"), 2000);
      } else {
        setSuccess("Account created! Redirecting...");
        setTimeout(() => navigate("/products"), 1000);
      }
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      const res = await fetch(`${API}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed");
      setResetToken(data.resetToken || data.data?.resetToken || "");
      setResetData(d => ({ ...d, token: data.resetToken || data.data?.resetToken || "" }));
      setForgotStep("token");
      setSuccess("Reset token generated! Use it below to set a new password.");
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (resetData.newPassword !== resetData.confirmNew) { setError("Passwords do not match"); return; }
    setError(""); setLoading(true);
    try {
      const res = await fetch(`${API}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetData.token, newPassword: resetData.newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Reset failed");
      setForgotStep("done");
      setSuccess("Password reset successful! You can now login.");
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">🛒 ShopZone</div>

        {/* Main tab toggle — only Login / Sign Up / Forgot */}
        <div className="auth-tabs">
          <button className={`auth-tab ${view === "login" ? "active" : ""}`}
            onClick={() => { setView("login"); setError(""); setSuccess(""); }}>Login</button>
          <button className={`auth-tab ${view === "register" ? "active" : ""}`}
            onClick={() => { setView("register"); setError(""); setSuccess(""); }}>Sign Up</button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        {/* ——— LOGIN ——— */}
        {view === "login" && (
          <form onSubmit={handleLogin} className="auth-form">
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="form-control" type="email" placeholder="you@example.com" required
                value={loginData.email} onChange={e => setLoginData(p => ({ ...p, email: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input className="form-control" type="password" placeholder="••••••••" required
                value={loginData.password} onChange={e => setLoginData(p => ({ ...p, password: e.target.value }))} />
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </button>
            <p className="auth-hint">
              <span className="auth-link" onClick={() => { setView("forgot"); setError(""); setSuccess(""); setForgotStep("email"); }}>
                Forgot password?
              </span>
            </p>
            <p className="auth-hint">
              Don't have an account? <span className="auth-link" onClick={() => setView("register")}>Create one</span>
            </p>
          </form>
        )}

        {/* ——— REGISTER ——— */}
        {view === "register" && (
          <form onSubmit={handleRegister} className="auth-form">
            {/* Role Toggle */}
            <div className="role-toggle">
              <label className="role-label">I am a:</label>
              <div className="role-pills">
                {["customer", "seller", "agent"].map(r => (
                  <button key={r} type="button"
                    className={`role-pill ${role === r ? "active" : ""}`}
                    onClick={() => setRole(r)}>
                    {r === "customer" ? "🛍️ Customer" : r === "seller" ? "🏪 Seller" : "🎧 Support Agent"}
                  </button>
                ))}
              </div>
              <p className="role-hint">
                {role === "customer"
                  ? "Browse & buy products"
                  : role === "seller"
                    ? "Sell products (requires admin verification)"
                    : "Live customer care & complaint resolution agent"}
              </p>
            </div>

            {/* Profile Image File Upload */}
            <div className="form-group">
              <label className="form-label">Profile Photo <small>(Upload from device)</small></label>
              <div className="profile-upload-row">
                <div className="profile-preview-circle">
                  {regData.profileImage ? (
                    <img src={regData.profileImage} alt="Profile" className="profile-preview-img" />
                  ) : (
                    <span className="profile-placeholder">👤</span>
                  )}
                </div>
                <div className="profile-upload-actions">
                  <label className="btn-upload-file">
                    📷 Choose File
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const base64 = await compressImageFile(file, 400, 400);
                          if (base64) setRegData(p => ({ ...p, profileImage: base64 }));
                        }
                      }}
                    />
                  </label>
                  {regData.profileImage && (
                    <button
                      type="button"
                      className="btn-remove-img"
                      onClick={() => setRegData(p => ({ ...p, profileImage: "" }))}
                    >
                      ✕ Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input className="form-control" type="text" placeholder="John Doe" required
                value={regData.name} onChange={e => setRegData(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="form-control" type="email" placeholder="you@example.com" required
                value={regData.email} onChange={e => setRegData(p => ({ ...p, email: e.target.value }))} />
            </div>

            {/* Seller: GSTN */}
            {role === "seller" && (
              <div className="form-group">
                <label className="form-label">GSTN Number <span className="required">*</span></label>
                <input className="form-control" type="text" placeholder="22AAAAA0000A1Z5" required
                  value={regData.gstn} onChange={e => setRegData(p => ({ ...p, gstn: e.target.value }))} />
                <small className="form-hint">Your GST Identification Number for seller verification</small>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Password</label>
              <input className="form-control" type="password" placeholder="Min 6 characters" required minLength={6}
                value={regData.password} onChange={e => setRegData(p => ({ ...p, password: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password</label>
              <input className="form-control" type="password" placeholder="Repeat password" required
                value={regData.confirmPassword} onChange={e => setRegData(p => ({ ...p, confirmPassword: e.target.value }))} />
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? "Creating account..." : role === "seller" ? "Register as Seller" : "Create Account"}
            </button>
            <p className="auth-hint">
              Already have an account? <span className="auth-link" onClick={() => setView("login")}>Sign in</span>
            </p>

            <div className="admin-hint-box">
              <strong>💡 Admin Registration:</strong> Admins are created via backend seed script or by an existing admin from the Admin Panel.
            </div>
          </form>
        )}

        {/* ——— FORGOT PASSWORD ——— */}
        {view === "forgot" && (
          <div className="auth-form">
            <h3 className="forgot-title">🔑 Reset Password</h3>

            {forgotStep === "email" && (
              <form onSubmit={handleForgotPassword}>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input className="form-control" type="email" placeholder="Enter your email" required
                    value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} />
                </div>
                <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
                  {loading ? "Sending..." : "Get Reset Token"}
                </button>
              </form>
            )}

            {forgotStep === "token" && (
              <form onSubmit={handleResetPassword}>
                <div className="form-group">
                  <label className="form-label">Reset Token</label>
                  <input className="form-control" type="text" value={resetData.token} readOnly
                    style={{ background: "#f1f5f9", fontFamily: "monospace", fontSize: "0.8rem" }} />
                </div>
                <div className="form-group">
                  <label className="form-label">New Password</label>
                  <input className="form-control" type="password" placeholder="Min 6 characters" required minLength={6}
                    value={resetData.newPassword} onChange={e => setResetData(p => ({ ...p, newPassword: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Confirm New Password</label>
                  <input className="form-control" type="password" placeholder="Repeat password" required
                    value={resetData.confirmNew} onChange={e => setResetData(p => ({ ...p, confirmNew: e.target.value }))} />
                </div>
                <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
                  {loading ? "Resetting..." : "Reset Password"}
                </button>
              </form>
            )}

            {forgotStep === "done" && (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <div style={{ fontSize: "3rem" }}>✅</div>
                <p>Password reset successful!</p>
                <button className="btn btn-primary" onClick={() => { setView("login"); setSuccess(""); }}>Go to Login</button>
              </div>
            )}

            <p className="auth-hint" style={{ marginTop: "16px" }}>
              <span className="auth-link" onClick={() => { setView("login"); setError(""); setSuccess(""); }}>← Back to Login</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
