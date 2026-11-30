import React, { useEffect, useState, useCallback } from "react";
import { Routes, Route, NavLink, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import "./admin.css";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL) || "https://microservices-mu.vercel.app/api";
const SOCKET_URL = (typeof process !== "undefined" && process.env.REACT_APP_SOCKET_URL) || "https://microservices-mu.vercel.app";
function authHeaders() { return { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }; }
function getUser() { try { return JSON.parse(localStorage.getItem("user")); } catch { return null; } }
const PLACEHOLDER = "https://placehold.co/48x48/e2e8f0/94a3b8?text=P";

// Safe array helper to prevent any .filter or .map crashes
function toArray(res, key) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.[key])) return res[key];
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function compressImageFile(file, maxWidth = 800, maxHeight = 800, quality = 0.8) {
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

// ——— Dashboard ———
function Dashboard() {
  const [stats, setStats] = useState({ users: 0, sellers: 0, pendingSellers: 0, products: 0, orders: 0, revenue: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch(`${API}/users`, { headers: authHeaders() }).then(r => r.json()).catch(() => ({ data: [] })),
      fetch(`${API}/products`).then(r => r.json()).catch(() => ({ data: [] })),
      fetch(`${API}/orders`, { headers: authHeaders() }).then(r => r.json()).catch(() => ({ data: [] })),
    ]).then(([ud, pd, od]) => {
      const users = toArray(ud, "users");
      const products = toArray(pd, "products");
      const orders = toArray(od, "orders");
      const sellers = users.filter(u => u?.role === "seller");
      const rev = orders.reduce((s, o) => s + (Number(o?.totalAmount) || 0), 0);

      setStats({
        users: users.length,
        sellers: sellers.length,
        pendingSellers: sellers.filter(s => !s.isVerified).length,
        products: products.length,
        orders: orders.length,
        revenue: rev,
      });
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });
  }, []);

  const cards = [
    { label: "Total Users", value: stats.users, icon: "👤", color: "#6366f1" },
    { label: "Sellers", value: stats.sellers, icon: "🏪", color: "#8b5cf6" },
    { label: "Pending Sellers", value: stats.pendingSellers, icon: "⏳", color: "#f59e0b" },
    { label: "Products", value: stats.products, icon: "📦", color: "#10b981" },
    { label: "Orders", value: stats.orders, icon: "🛒", color: "#3b82f6" },
    { label: "Revenue", value: "₹" + (stats.revenue || 0).toFixed(2), icon: "💰", color: "#ef4444" },
  ];

  if (loading) return <div className="center-loader"><div className="spinner" /></div>;

  return (
    <div className="admin-content">
      <h2 className="section-title">Dashboard Overview</h2>
      <div className="stats-grid">
        {cards.map(c => (
          <div key={c.label} className="stat-card">
            <div className="stat-icon" style={{ background: c.color + "15", color: c.color }}>{c.icon}</div>
            <div className="stat-info">
              <span className="stat-value" style={{ color: c.color }}>{c.value}</span>
              <span className="stat-label">{c.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ——— Comprehensive Seller Verification & Audit Modal ———
function SellerVerificationModal({ seller, onClose, onVerified }) {
  const [checks, setChecks] = useState({
    gstn: !!seller.gstn,
    identity: null,
    contact: null,
    address: null
  });
  const [rejectionNote, setRejectionNote] = useState(seller.rejectionReason || "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const toggleCheck = (key, val) => {
    setChecks(prev => ({ ...prev, [key]: val }));
  };

  const allPassed = checks.gstn === true && checks.identity === true && checks.contact === true && checks.address === true;
  const anyRejected = checks.gstn === false || checks.identity === false || checks.contact === false || checks.address === false;

  const handleDecision = async (status) => {
    if (status === "approved" && !allPassed) {
      setError("Cannot activate: All 4 checklist criteria must be verified with ✓ Pass before final activation.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API}/users/${seller._id}/verify`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({
          status,
          reason: rejectionNote || (status === "rejected" ? "Verification criteria failed. Please re-upload your business details." : ""),
          checklist: checks
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to process verification");
      if (onVerified) onVerified(seller._id, data.data || { isVerified: status === "approved" });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const formatAddress = (addr) => {
    if (!addr) return "Not provided";
    if (typeof addr === "string") return addr;
    const parts = [addr.street, addr.city, addr.state, addr.postalCode, addr.country].filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : "Not provided";
  };

  const checklistItems = [
    {
      key: "gstn",
      title: "1. GSTN Tax Identification",
      desc: `Check registered GSTN: ${seller.gstn || "No GSTN provided"}`
    },
    {
      key: "identity",
      title: "2. Business Identity & Profile",
      desc: `Verify legal business name: "${seller.name}" and account details`
    },
    {
      key: "contact",
      title: "3. Contact & Phone Verification",
      desc: `Verify contact email (${seller.email}) and phone (${seller.phone || "Not provided"})`
    },
    {
      key: "address",
      title: "4. Physical Warehouse / Address",
      desc: `Verify dispatch address: ${formatAddress(seller.address)}`
    }
  ];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="verify-modal-box" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0, fontSize: "1.1rem" }}>🏪 Seller Verification & Activation Audit</h3>
            <small style={{ color: "#64748b" }}>Seller ID: {seller._id} • Role: {seller.role}</small>
          </div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ padding: "20px" }}>
          {error && <div className="alert alert-error">{error}</div>}

          {/* Seller Information Cards */}
          <div className="verify-info-grid">
            <div className="verify-info-item">
              <span className="verify-info-label">Seller / Business Name</span>
              <span className="verify-info-val">{seller.name}</span>
            </div>
            <div className="verify-info-item">
              <span className="verify-info-label">Registered Email</span>
              <span className="verify-info-val">{seller.email}</span>
            </div>
            <div className="verify-info-item">
              <span className="verify-info-label">GSTN Number</span>
              <span className="verify-info-val" style={{ fontFamily: "monospace", color: "#6366f1" }}>{seller.gstn || "N/A"}</span>
            </div>
            <div className="verify-info-item">
              <span className="verify-info-label">Phone Contact</span>
              <span className="verify-info-val">{seller.phone || "N/A"}</span>
            </div>
            <div className="verify-info-item" style={{ gridColumn: "span 2" }}>
              <span className="verify-info-label">Physical Business Address</span>
              <span className="verify-info-val">{formatAddress(seller.address)}</span>
            </div>
            <div className="verify-info-item">
              <span className="verify-info-label">Current Status</span>
              <span className="verify-info-val">
                {seller.isVerified ? (
                  <span className="badge badge-success">✓ Active & Verified</span>
                ) : (
                  <span className="badge badge-warning">⏳ Pending Audit</span>
                )}
              </span>
            </div>
            <div className="verify-info-item">
              <span className="verify-info-label">Applied On</span>
              <span className="verify-info-val">{seller.createdAt ? new Date(seller.createdAt).toLocaleString() : "N/A"}</span>
            </div>
          </div>

          <h4 style={{ margin: "0 0 10px 0", fontSize: "0.95rem", color: "#1e293b" }}>
            Verification Audit Checklist (Select Tick ✓ or Reject ✕):
          </h4>

          {/* Interactive Checklist Cards */}
          <div className="checklist-container">
            {checklistItems.map(item => {
              const passed = checks[item.key] === true;
              const rejected = checks[item.key] === false;

              return (
                <div key={item.key} className={`checklist-card ${passed ? "passed" : rejected ? "rejected" : ""}`}>
                  <div>
                    <strong style={{ fontSize: "0.88rem", display: "block", color: "#1e293b" }}>{item.title}</strong>
                    <small style={{ color: "#64748b", fontSize: "0.8rem" }}>{item.desc}</small>
                  </div>
                  <div className="check-toggle-group">
                    <button
                      type="button"
                      className={`btn-tick ${passed ? "active" : ""}`}
                      onClick={() => toggleCheck(item.key, true)}
                      title="Mark Criteria as Verified"
                    >
                      ✓ Pass
                    </button>
                    <button
                      type="button"
                      className={`btn-reject ${rejected ? "active" : ""}`}
                      onClick={() => toggleCheck(item.key, false)}
                      title="Mark Criteria as Failed / Rejected"
                    >
                      ✕ Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Rejection Note if any check rejected or not all passed */}
          {anyRejected && (
            <div style={{ marginTop: "12px", padding: "10px 14px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", color: "#991b1b", fontSize: "0.85rem" }}>
              <strong>⚠️ Final Activation Disabled:</strong> One or more audit checklist criteria were rejected. You cannot activate this account until all criteria pass. Please enter notes below and submit rejection so the seller is instructed to re-upload documents or correct their profile details.
            </div>
          )}

          {!allPassed && (
            <div style={{ marginTop: "12px" }}>
              <label style={{ fontSize: "0.82rem", fontWeight: 700, color: anyRejected ? "#b91c1c" : "#334155" }}>
                Rejection Reason / Required Re-submissions for Seller:
              </label>
              <textarea
                className="form-control"
                rows={2}
                placeholder="Explain why verification failed (e.g., GSTN does not match business name, warehouse address unverified). Seller will be asked to re-upload..."
                value={rejectionNote}
                onChange={e => setRejectionNote(e.target.value)}
                style={{ marginTop: "4px", borderColor: anyRejected ? "#fca5a5" : "#cbd5e1", width: "100%", padding: "8px 12px", borderRadius: "6px" }}
              />
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ background: "#f8fafc", gap: "10px", display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={submitting}
            onClick={() => handleDecision("rejected")}
            style={{ background: "#ef4444", borderColor: "#ef4444", color: "#fff" }}
          >
            {submitting ? "Processing..." : "✕ Reject Application & Request Re-upload"}
          </button>
          <button
            type="button"
            className="btn btn-success"
            disabled={submitting || !allPassed}
            onClick={() => handleDecision("approved")}
            style={{
              background: allPassed ? "#10b981" : "#94a3b8",
              borderColor: allPassed ? "#10b981" : "#94a3b8",
              color: "#fff",
              cursor: allPassed ? "pointer" : "not-allowed"
            }}
            title={allPassed ? "Activate this seller account" : "All 4 criteria must be marked ✓ Pass before activation is enabled"}
          >
            {submitting ? "Activating..." : "✓ Final Approve for Activation"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ——— User Management ———
function Users() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [actionLoading, setActionLoading] = useState(null);
  const [reviewSeller, setReviewSeller] = useState(null);

  const fetchUsers = useCallback(() => {
    setLoading(true);
    fetch(`${API}/users`, { headers: authHeaders() })
      .then(r => r.json())
      .then(d => {
        setUsers(toArray(d, "users"));
        setLoading(false);
      })
      .catch(() => {
        setUsers([]);
        setLoading(false);
      });
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  // Real-time synchronization for instant approval, registration and block across all active admin sessions
  useEffect(() => {
    let socket;
    try {
      socket = io(SOCKET_URL, {
        transports: ["polling"],
        reconnectionAttempts: 2,
        autoConnect: false
      });
      socket.connect();

      socket.on("user_verified", (payload) => {
        if (payload?.userId) {
          setUsers(prev => prev.map(u => u._id === payload.userId ? { ...u, isVerified: payload.isVerified, status: payload.status } : u));
        }
        fetchUsers();
      });

      socket.on("user_blocked", (payload) => {
        if (payload?.userId) {
          setUsers(prev => prev.map(u => u._id === payload.userId ? { ...u, isBlocked: true } : u));
        }
        fetchUsers();
      });

      socket.on("user_unblocked", (payload) => {
        if (payload?.userId) {
          setUsers(prev => prev.map(u => u._id === payload.userId ? { ...u, isBlocked: false } : u));
        }
        fetchUsers();
      });

      // Auto-update admin users list on new account registration or user update
      socket.on("user_registered", () => {
        fetchUsers();
      });

      socket.on("user_updated", () => {
        fetchUsers();
      });
    } catch {}

    // Silent background poll (every 3 seconds) for serverless environments
    const timer = setInterval(() => {
      fetch(`${API}/users`, { headers: authHeaders() })
        .then(r => r.json())
        .then(d => {
          const fresh = toArray(d, "users");
          setUsers(prev => {
            if (fresh.length !== prev.length || fresh.some((fu, i) => fu._id !== prev[i]?._id || fu.isVerified !== prev[i]?.isVerified || fu.isBlocked !== prev[i]?.isBlocked)) {
              return fresh;
            }
            return prev;
          });
        })
        .catch(() => {});
    }, 3000);

    return () => {
      if (socket) socket.disconnect();
      clearInterval(timer);
    };
  }, [fetchUsers]);

  const verifyUser = async (id) => {
    setActionLoading(id);
    await fetch(`${API}/users/${id}/verify`, { method: "PUT", headers: authHeaders(), body: JSON.stringify({ status: "approved" }) }).catch(() => {});
    fetchUsers();
    setActionLoading(null);
  };
  const blockUser = async (id) => {
    setActionLoading(id);
    await fetch(`${API}/users/${id}/block`, { method: "PUT", headers: authHeaders() }).catch(() => {});
    fetchUsers();
    setActionLoading(null);
  };
  const unblockUser = async (id) => {
    setActionLoading(id);
    await fetch(`${API}/users/${id}/unblock`, { method: "PUT", headers: authHeaders() }).catch(() => {});
    fetchUsers();
    setActionLoading(null);
  };

  let filtered = (users || []).filter(u =>
    u?.name?.toLowerCase().includes(search.toLowerCase()) ||
    u?.email?.toLowerCase().includes(search.toLowerCase())
  );
  if (filter === "customers") filtered = filtered.filter(u => u?.role === "customer");
  if (filter === "sellers") filtered = filtered.filter(u => u?.role === "seller");
  if (filter === "admins") filtered = filtered.filter(u => u?.role === "admin");
  if (filter === "blocked") filtered = filtered.filter(u => u?.isBlocked);
  if (filter === "pending") filtered = filtered.filter(u => u?.role === "seller" && !u?.isVerified);

  return (
    <div className="admin-content">
      <h2 className="section-title">User Management</h2>

      <div className="toolbar">
        <input className="form-control search-sm" placeholder="🔍 Search users..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="filter-tabs">
          {[["all","All"],["customers","Customers"],["sellers","Sellers"],["admins","Admins"],["pending","Pending"],["blocked","Blocked"]].map(([k,v]) => (
            <button key={k} className={`filter-tab ${filter === k ? "active" : ""}`} onClick={() => setFilter(k)}>{v}</button>
          ))}
        </div>
      </div>

      {loading ? <div className="center-loader"><div className="spinner" /></div> : (
        <div className="table-card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>GSTN</th><th>Joined</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.map(u => (
                  <tr key={u._id} className={u.isBlocked ? "row-blocked" : ""}>
                    <td>
                      <div className="user-cell">
                        <div className="avatar-sm">
                          {u.profileImage ? <img src={u.profileImage} alt="" /> : (u.name?.[0] || "U").toUpperCase()}
                        </div>
                        <span>{u.name || "User"}</span>
                      </div>
                    </td>
                    <td>{u.email}</td>
                    <td><span className={`badge badge-${u.role === "admin" ? "warning" : u.role === "seller" ? "primary" : "success"}`}>{u.role}</span></td>
                    <td>
                      {u.isBlocked && <span className="badge badge-danger">Blocked</span>}
                      {u.role === "seller" && !u.isVerified && !u.isBlocked && <span className="badge badge-warning">Pending Audit</span>}
                      {!u.isBlocked && (u.role !== "seller" || u.isVerified) && <span className="badge badge-success">Active</span>}
                    </td>
                    <td><span className="gstn-text">{u.gstn || "—"}</span></td>
                    <td>{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}</td>
                    <td>
                      <div className="action-btns">
                        {u.role === "seller" && !u.isVerified && (
                          <button
                            className="btn btn-primary btn-xs"
                            style={{ background: "#4f46e5", borderColor: "#4f46e5" }}
                            onClick={() => setReviewSeller(u)}
                            title="Open detailed seller info verification modal"
                          >
                            🔍 Review & Verify
                          </button>
                        )}
                        {u.role !== "admin" && (
                          !u.isBlocked ? (
                            <button className="btn btn-danger btn-xs" disabled={actionLoading === u._id} onClick={() => blockUser(u._id)}>Block</button>
                          ) : (
                            <button className="btn btn-success btn-xs" disabled={actionLoading === u._id} onClick={() => unblockUser(u._id)}>Unblock</button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && <p className="empty-msg">No users found.</p>}
          </div>
        </div>
      )}

      {/* Seller Verification Modal */}
      {reviewSeller && (
        <SellerVerificationModal
          seller={reviewSeller}
          onClose={() => setReviewSeller(null)}
          onVerified={(uid, updated) => {
            setUsers(prev => prev.map(u => u._id === uid ? { ...u, ...updated } : u));
          }}
        />
      )}
    </div>
  );
}

// ——— Product Management ———
function Products() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: "", description: "", price: "", category: "", stock: "", imageUrl: "", sku: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const fetchProducts = useCallback(() => {
    setLoading(true);
    fetch(`${API}/products`)
      .then(r => r.json())
      .then(d => {
        setProducts(toArray(d, "products"));
        setLoading(false);
      })
      .catch(() => {
        setProducts([]);
        setLoading(false);
      });
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const openAdd = () => { setForm({ name: "", description: "", price: "", category: "", stock: "", imageUrl: "", sku: "" }); setModal("add"); setError(""); };
  const openEdit = (p) => { setForm({ name: p.name || "", description: p.description || "", price: String(p.price || 0), category: p.category || "", stock: String(p.stock || 0), imageUrl: p.imageUrl || "", sku: p.sku || "" }); setModal(p); setError(""); };

  const handleSave = async () => {
    if (!form.name || !form.price || !form.category) { setError("Name, price & category required"); return; }
    setSaving(true); setError("");
    try {
      const isEdit = modal && modal !== "add";
      const url = isEdit ? `${API}/products/${modal._id}` : `${API}/products`;
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({ ...form, price: Number(form.price), stock: Number(form.stock || 0) })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Save failed");
      fetchProducts();
      setModal(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this product?")) return;
    await fetch(`${API}/products/${id}`, { method: "DELETE", headers: authHeaders() }).catch(() => {});
    fetchProducts();
  };

  return (
    <div className="admin-content">
      <div className="toolbar">
        <h2 className="section-title" style={{ margin: 0 }}>Products</h2>
        <button className="btn btn-primary btn-sm" onClick={openAdd}>+ Add Product</button>
      </div>

      {loading ? <div className="center-loader"><div className="spinner" /></div> : (
        <div className="table-card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Image</th><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th><th>Actions</th></tr></thead>
              <tbody>
                {(products || []).map(p => (
                  <tr key={p._id}>
                    <td><img src={p.imageUrl || PLACEHOLDER} alt="" className="table-thumb" onError={e => { e.target.src = PLACEHOLDER; }} /></td>
                    <td><strong>{p.name}</strong><br /><small style={{ color: "#94a3b8" }}>{p.sku || ""}</small></td>
                    <td><span className="badge badge-primary">{p.category}</span></td>
                    <td><strong style={{ color: "#6366f1" }}>{"₹"}{(Number(p.price) || 0).toFixed(2)}</strong></td>
                    <td><span className={`badge ${p.stock > 10 ? "badge-success" : p.stock > 0 ? "badge-warning" : "badge-danger"}`}>{p.stock}</span></td>
                    <td>{"★".repeat(Math.round(p.ratings?.average || 0))} ({p.ratings?.count || 0})</td>
                    <td>
                      <div className="action-btns">
                        <button className="btn btn-ghost btn-xs" onClick={() => openEdit(p)}>✏️</button>
                        <button className="btn btn-danger btn-xs" onClick={() => handleDelete(p._id)}>🗑️</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {products.length === 0 && <p className="empty-msg">No products found.</p>}
          </div>
        </div>
      )}

      {modal !== null && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{modal === "add" ? "Add Product" : "Edit Product"}</h3>
              <button className="modal-close" onClick={() => setModal(null)}>✕</button>
            </div>
            {error && <div className="alert alert-error" style={{ margin: "0 20px" }}>{error}</div>}
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Product Image <small>(Upload from device)</small></label>
                <div style={{ display: "flex", alignItems: "center", gap: "14px", padding: "10px", background: "#f8fafc", borderRadius: "8px", border: "1px dashed #cbd5e1" }}>
                  <img
                    src={form.imageUrl || PLACEHOLDER}
                    alt=""
                    style={{ width: "50px", height: "50px", borderRadius: "6px", objectFit: "cover", border: "1px solid #e2e8f0" }}
                    onError={e => { e.target.src = PLACEHOLDER; }}
                  />
                  <label className="btn btn-primary btn-xs" style={{ cursor: "pointer", margin: 0 }}>
                    📁 Choose File
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const base64 = await compressImageFile(file, 800, 800);
                          if (base64) setForm(p => ({ ...p, imageUrl: base64 }));
                        }
                      }}
                    />
                  </label>
                  {form.imageUrl && form.imageUrl !== PLACEHOLDER && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      style={{ color: "#ef4444", borderColor: "#fecaca" }}
                      onClick={() => setForm(p => ({ ...p, imageUrl: "" }))}
                    >
                      ✕ Remove
                    </button>
                  )}
                </div>
              </div>

              {[["name","Name","text"],["description","Description","text"],["price","Price (₹)","number"],["category","Category","text"],["stock","Stock","number"],["sku","SKU","text"]].map(([f,l,t]) => (
                <div key={f} className="form-group">
                  <label className="form-label">{l}</label>
                  <input className="form-control" type={t} value={form[f]} onChange={e => setForm(p => ({ ...p, [f]: e.target.value }))} placeholder={l} />
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={saving} onClick={handleSave}>{saving ? "Saving..." : "Save"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ——— Order Management ———
function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchOrders = useCallback(() => {
    setLoading(true);
    fetch(`${API}/orders`, { headers: authHeaders() })
      .then(r => r.json())
      .then(d => {
        setOrders(toArray(d, "orders"));
        setLoading(false);
      })
      .catch(() => {
        setOrders([]);
        setLoading(false);
      });
  }, []);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const updateStatus = async (id, status) => {
    await fetch(`${API}/orders/${id}/status`, { method: "PUT", headers: authHeaders(), body: JSON.stringify({ status }) }).catch(() => {});
    fetchOrders();
  };

  const statusClass = {
    pending: "warning",
    confirmed: "primary",
    paid: "success",
    processing: "primary",
    shipped: "primary",
    delivered: "success",
    cancelled: "danger"
  };

  return (
    <div className="admin-content">
      <h2 className="section-title">Order Management</h2>
      {loading ? <div className="center-loader"><div className="spinner" /></div> : (
        <div className="table-card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Customer</th><th>Items</th><th>Total</th><th>Date</th><th>Status</th><th>Update</th></tr></thead>
              <tbody>
                {(orders || []).map(o => {
                  const s = (o.status || "pending").toLowerCase();
                  return (
                    <tr key={o._id}>
                      <td><code style={{ fontSize: "0.75rem" }}>{o._id?.slice(-8)}</code></td>
                      <td>{o.userEmail || o.userId || "Customer"}</td>
                      <td>{(o.items || []).length} item(s)</td>
                      <td><strong style={{ color: "#6366f1" }}>{"₹"}{(Number(o.totalAmount) || 0).toFixed(2)}</strong></td>
                      <td>{o.createdAt ? new Date(o.createdAt).toLocaleDateString() : "—"}</td>
                      <td><span className={`badge badge-${statusClass[s] || "gray"}`}>{o.status}</span></td>
                      <td>
                        <select className="select-sm" value={s} onChange={e => updateStatus(o._id, e.target.value.toUpperCase())}>
                          {["pending", "confirmed", "paid", "processing", "shipped", "delivered", "cancelled"].map(st => (
                            <option key={st} value={st}>{st.toUpperCase()}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {orders.length === 0 && <p className="empty-msg">No orders found.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

// ——— Admin Shell ———
export default function AdminApp() {
  const user = getUser();
  const navigate = useNavigate();
  const [sideOpen, setSideOpen] = useState(false);

  return (
    <div className="admin-layout">
      {sideOpen && <div className="sidebar-overlay" onClick={() => setSideOpen(false)} />}

      <aside className={`admin-sidebar ${sideOpen ? "open" : ""}`}>
        <div className="sidebar-header">
          <span className="sidebar-logo">⚙️ Admin Hub</span>
          <button className="sidebar-close" onClick={() => setSideOpen(false)}>✕</button>
        </div>
        <div className="sidebar-user">
          <div className="avatar-sm">{(user?.name?.[0] || "A").toUpperCase()}</div>
          <div><strong>{user?.name || "Administrator"}</strong><br /><small>{user?.role}</small></div>
        </div>
        <nav className="sidebar-nav">
          <NavLink to="/admin" end className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`} onClick={() => setSideOpen(false)}>📊 Dashboard</NavLink>
          <NavLink to="/admin/users" className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`} onClick={() => setSideOpen(false)}>👥 Users</NavLink>
          <NavLink to="/admin/products" className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`} onClick={() => setSideOpen(false)}>📦 Products</NavLink>
          <NavLink to="/admin/orders" className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`} onClick={() => setSideOpen(false)}>🛒 Orders</NavLink>
        </nav>
        <button className="sidebar-logout" onClick={() => { localStorage.clear(); navigate("/login"); }}>⬅️ Logout</button>
      </aside>

      <main className="admin-main">
        <div className="admin-topbar">
          <button className="sidebar-toggle" onClick={() => setSideOpen(true)}>☰</button>
          <span className="topbar-title">Admin Dashboard</span>
        </div>
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="users" element={<Users />} />
          <Route path="products" element={<Products />} />
          <Route path="orders" element={<Orders />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
    </div>
  );
}
