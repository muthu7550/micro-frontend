import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import WalletModal from "./WalletModal";
import DailySpinModal from "./DailySpinModal";

export default function Navbar() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [dropOpen, setDropOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [walletBal, setWalletBal] = useState(0);
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showSpinModal, setShowSpinModal] = useState(false);

  const role = user?.role || "customer";
  const isCustomer = role === "customer" || !user;
  const isSeller = role === "seller";
  const isAdmin = role === "admin";
  const isAgent = role === "agent";
  const canHaveWallet = role === "customer" || role === "seller";
  const canSpinWheel = role === "customer";

  const fetchWallet = () => {
    const token = localStorage.getItem("token");
    if (!token || !canHaveWallet) return;
    fetch("https://microservices-mu.vercel.app/api/users/wallet/balance", {
      headers: { Authorization: "Bearer " + token }
    })
      .then(r => r.json())
      .then(d => {
        if (d?.data?.walletBalance !== undefined) setWalletBal(Number(d.data.walletBalance));
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (user && canHaveWallet) fetchWallet();
    const sync = () => {
      if (canHaveWallet) fetchWallet();
    };
    window.addEventListener("wallet-change", sync);
    return () => window.removeEventListener("wallet-change", sync);
  }, [user, canHaveWallet]);

  const handleLogout = () => { logout(); navigate("/login"); setDropOpen(false); };
  const isActive = (path) => location.pathname.startsWith(path) ? "nav-link active" : "nav-link";

  // Close dropdown on outside click
  useEffect(() => {
    const close = () => setDropOpen(false);
    if (dropOpen) document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [dropOpen]);

  return (
    <nav className="navbar">
      <div className="nav-container">
        <Link
          to={isAdmin ? "/admin" : isAgent ? "/orders/support-desk" : "/products"}
          className="nav-brand"
          onClick={() => setMobileOpen(false)}
        >
          <span className="brand-icon">🛒</span>
          <span className="brand-text">ShopZone</span>
        </Link>

        <div className={`nav-links ${mobileOpen ? "open" : ""}`}>
          {!isAdmin && !isAgent && (
            <Link to="/products" className={isActive("/products")} onClick={() => setMobileOpen(false)}>Products</Link>
          )}
          {user && !isAdmin && !isAgent && (
            <Link to="/orders" className={isActive("/orders")} onClick={() => setMobileOpen(false)}>
              {isSeller ? "Customer Orders" : "My Orders"}
            </Link>
          )}
          {(isAgent || isAdmin) && (
            <Link to="/orders/support-desk" className={isActive("/orders/support-desk")} onClick={() => setMobileOpen(false)}>
              🎧 Support Desk
            </Link>
          )}
          {isSeller && (
            <Link to="/seller" className={isActive("/seller")} onClick={() => setMobileOpen(false)}>
              My Products {!user.isVerified && <span className="pending-badge">Pending</span>}
            </Link>
          )}
          {isAdmin && (
            <Link to="/admin" className={isActive("/admin")} onClick={() => setMobileOpen(false)}>Admin Panel</Link>
          )}
        </div>

        <div className="nav-actions">
          {/* Daily Spin & Win Button - ONLY FOR CUSTOMERS */}
          {canSpinWheel && (
            <button
              type="button"
              onClick={() => setShowSpinModal(true)}
              style={{
                background: "linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)",
                color: "#0f172a",
                border: "none",
                padding: "5px 12px",
                borderRadius: "14px",
                fontSize: "0.78rem",
                fontWeight: 800,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                boxShadow: "0 2px 8px rgba(245, 158, 11, 0.3)"
              }}
              title="Daily Spin & Win Offer Money & Vouchers"
            >
              🎰 Spin & Win!
            </button>
          )}

          {/* Interactive Wallet Balance Pill - ONLY FOR CUSTOMER & SELLER */}
          {canHaveWallet && (
            <span
              style={{
                background: "#ecfdf5",
                color: "#059669",
                border: "1.5px solid #a7f3d0",
                padding: "4px 10px",
                borderRadius: "12px",
                fontSize: "0.78rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                cursor: "pointer",
                transition: "all 0.2s ease"
              }}
              onClick={() => setShowWalletModal(true)}
              title="Click to Deposit, Withdraw or View Wallet Passbook"
            >
              💳 ₹{walletBal.toFixed(2)}
            </span>
          )}

          {!isAdmin && !isAgent && (
            <Link to="/orders/cart" className="cart-btn">
              🛒
              {count > 0 && <span className="cart-badge">{count}</span>}
            </Link>
          )}

          {user ? (
            <div className="user-menu" onClick={(e) => { e.stopPropagation(); setDropOpen(!dropOpen); }}>
              <div className="user-avatar">
                {user.profileImage
                  ? <img src={user.profileImage} alt="" className="avatar-img" />
                  : user.name?.[0]?.toUpperCase() || "U"
                }
              </div>
              {dropOpen && (
                <div className="dropdown" onClick={e => e.stopPropagation()}>
                  <div className="dropdown-info">
                    <strong>{user.name}</strong>
                    <small>{user.email}</small>
                    <span className={`role-badge role-${user.role}`}>{user.role}</span>
                    {user.role === "seller" && !user.isVerified && (
                      <span className="role-badge role-pending">⏳ Pending Verification</span>
                    )}
                    {canHaveWallet && (
                      <span
                        style={{ fontSize: "0.78rem", color: "#059669", fontWeight: 700, marginTop: "4px", display: "block", cursor: "pointer" }}
                        onClick={() => { setDropOpen(false); setShowWalletModal(true); }}
                      >
                        💳 Wallet: ₹{walletBal.toFixed(2)} (Deposit / Withdraw)
                      </span>
                    )}
                  </div>
                  <hr />
                  <button onClick={handleLogout} className="dropdown-item logout">⬅️ Logout</button>
                </div>
              )}
            </div>
          ) : (
            <div className="auth-actions">
              <Link to="/login" className="btn btn-ghost btn-sm">Login</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Sign Up</Link>
            </div>
          )}
        </div>

        <button className="hamburger" onClick={() => setMobileOpen(!mobileOpen)}>
          {mobileOpen ? "✕" : "☰"}
        </button>
      </div>

      {/* Wallet Deposit & Withdrawal Modal */}
      {showWalletModal && (
        <WalletModal
          onClose={() => setShowWalletModal(false)}
          onBalanceUpdated={(newBal) => setWalletBal(newBal)}
        />
      )}

      {/* Daily Spin & Win Game Modal */}
      {showSpinModal && (
        <DailySpinModal
          user={user}
          onClose={() => setShowSpinModal(false)}
        />
      )}
    </nav>
  );
}
