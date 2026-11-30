import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";

export default function Navbar() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [dropOpen, setDropOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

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
        <Link to="/products" className="nav-brand" onClick={() => setMobileOpen(false)}>
          <span className="brand-icon">🛒</span>
          <span className="brand-text">ShopZone</span>
        </Link>

        <div className={`nav-links ${mobileOpen ? "open" : ""}`}>
          <Link to="/products" className={isActive("/products")} onClick={() => setMobileOpen(false)}>Products</Link>
          {user && <Link to="/orders" className={isActive("/orders")} onClick={() => setMobileOpen(false)}>My Orders</Link>}
          {(user?.role === "agent" || user?.role === "admin") && (
            <Link to="/orders/support-desk" className={isActive("/orders/support-desk")} onClick={() => setMobileOpen(false)}>
              🎧 Support Desk
            </Link>
          )}
          {user?.role === "seller" && (
            <Link to="/seller" className={isActive("/seller")} onClick={() => setMobileOpen(false)}>
              My Products {!user.isVerified && <span className="pending-badge">Pending</span>}
            </Link>
          )}
          {user?.role === "admin" && <Link to="/admin" className={isActive("/admin")} onClick={() => setMobileOpen(false)}>Admin Panel</Link>}
        </div>

        <div className="nav-actions">
          <Link to="/orders/cart" className="cart-btn">
            🛒
            {count > 0 && <span className="cart-badge">{count}</span>}
          </Link>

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
    </nav>
  );
}
