import React, { useEffect, useState, useCallback, useRef } from "react";
import { Routes, Route, useNavigate, useParams } from "react-router-dom";
import "./products.css";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL)
  || (typeof window !== "undefined" && window.location.hostname === "localhost" ? "http://localhost:5000/api" : "https://microservices-mu.vercel.app/api");
const PLACEHOLDER = "https://placehold.co/400x400/e2e8f0/94a3b8?text=No+Image";

function getToken() { return localStorage.getItem("token"); }
function getUser() { try { return JSON.parse(localStorage.getItem("user")); } catch { return null; } }
function authHeaders() { return { "Content-Type": "application/json", Authorization: "Bearer " + getToken() }; }

function imgSrc(url) {
  return url && url !== "" ? url : PLACEHOLDER;
}

// Custom Hook: Debounce value
function useDebounce(value, delay = 350) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

// Client-side image compressor for file uploads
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

// Live reactive local cart hook
function useCart() {
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem("cart") || "[]"); } catch { return []; }
  });

  const sync = useCallback(() => {
    try { setCart(JSON.parse(localStorage.getItem("cart") || "[]")); } catch { setCart([]); }
  }, []);

  useEffect(() => {
    window.addEventListener("storage", sync);
    window.addEventListener("cart-change", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("cart-change", sync);
    };
  }, [sync]);

  const updateQty = useCallback((product, qty) => {
    let currentCart = [];
    try { currentCart = JSON.parse(localStorage.getItem("cart") || "[]"); } catch {}
    const idx = currentCart.findIndex(i => i._id === product._id);
    if (qty <= 0) {
      if (idx > -1) currentCart.splice(idx, 1);
    } else {
      if (idx > -1) currentCart[idx].qty = qty;
      else currentCart.push({ ...product, qty });
    }
    localStorage.setItem("cart", JSON.stringify(currentCart));
    setCart([...currentCart]);
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("cart-change"));
  }, []);

  return { cart, updateQty };
}

// ——— Star Rating ———
function StarRating({ value = 0, count = 0 }) {
  return (
    <div className="star-rating">
      {[1, 2, 3, 4, 5].map(i => (
        <span key={i} className={i <= Math.round(value) ? "star filled" : "star"}>★</span>
      ))}
      <span className="rating-count">({count})</span>
    </div>
  );
}

// ——— Product Card ———
function ProductCard({ product, cartQty = 0, onUpdateQty, isSeller = false }) {
  return (
    <div className="product-card premium-card">
      <div className="product-img-wrap">
        <img
          src={imgSrc(product.imageUrl)}
          alt={product.name}
          className="product-img"
          onError={e => { e.target.src = PLACEHOLDER; }}
          loading="lazy"
        />
        {product.stock < 5 && product.stock > 0 && <span className="stock-low">Only {product.stock} left</span>}
        {product.stock === 0 && <div className="sold-out-overlay">Sold Out</div>}
      </div>
      <div className="product-body">
        <span className="category-badge">{product.category}</span>
        <h3 className="product-name">{product.name}</h3>
        <p className="product-desc">
          {product.description?.slice(0, 80)}{product.description?.length > 80 ? "..." : ""}
        </p>
        <StarRating value={product.ratings?.average} count={product.ratings?.count} />
        <div className="product-footer">
          <span className="product-price">{"₹"}{(product.price || 0).toFixed(2)}</span>
          {isSeller ? (
            <span className="seller-view-badge">Seller View</span>
          ) : product.stock === 0 ? (
            <button className="btn btn-ghost btn-sm" disabled>Sold Out</button>
          ) : cartQty > 0 ? (
            <div className="inline-cart-qty" onClick={(e) => e.stopPropagation()}>
              <button
                className="qty-btn"
                title="Decrease"
                onClick={(e) => { e.stopPropagation(); onUpdateQty(product, cartQty - 1); }}
              >
                −
              </button>
              <span className="qty-num">{cartQty}</span>
              <button
                className="qty-btn"
                title="Increase"
                onClick={(e) => { e.stopPropagation(); onUpdateQty(product, Math.min(product.stock || 99, cartQty + 1)); }}
              >
                +
              </button>
            </div>
          ) : (
            <button
              className="btn btn-primary btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                onUpdateQty(product, 1);
              }}
            >
              + Add to Cart
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ——— Product List with Debounced Search Dropdown ———
function ProductList() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  // Search & Filter State
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebounce(searchInput, 350);
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("name");

  // Live Search Dropdown Suggestions
  const [showDropdown, setShowDropdown] = useState(false);
  const [dropdownMatches, setDropdownMatches] = useState([]);
  const searchWrapperRef = useRef(null);

  const user = getUser();
  const isSeller = user?.role === "seller";
  const { cart, updateQty } = useCart();

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Update live dropdown suggestions when searchInput changes
  useEffect(() => {
    if (searchInput.trim().length > 1) {
      const q = searchInput.toLowerCase();
      const matches = products.filter(
        p => p.name?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)
      ).slice(0, 5);
      setDropdownMatches(matches);
      setShowDropdown(true);
    } else {
      setDropdownMatches([]);
      setShowDropdown(false);
    }
  }, [searchInput, products]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (category) params.set("category", category);
      const res = await fetch(`${API}/products?${params}`);
      const data = await res.json();
      let prods = data.products || data.data || [];
      if (sort === "price-asc") prods = [...prods].sort((a, b) => a.price - b.price);
      if (sort === "price-desc") prods = [...prods].sort((a, b) => b.price - a.price);
      if (sort === "rating") prods = [...prods].sort((a, b) => (b.ratings?.average || 0) - (a.ratings?.average || 0));
      setProducts(prods);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, category, sort]);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch(`${API}/products/categories`);
      const data = await res.json();
      setCategories(data.categories || data.data || []);
    } catch {}
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);
  useEffect(() => { fetchCategories(); }, [fetchCategories]);

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Explore Catalog</h1>
        <p className="page-subtitle">{products.length} quality product{products.length !== 1 ? "s" : ""} available</p>
      </div>

      {/* Filters Bar with Debounced Search Dropdown */}
      <div className="filters-bar">
        <div className="search-box-wrapper" ref={searchWrapperRef}>
          <input
            className="form-control search-input"
            type="search"
            placeholder="🔍 Search products by name, specs..."
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            onFocus={() => { if (dropdownMatches.length > 0) setShowDropdown(true); }}
          />
          {/* Live Search Dropdown */}
          {showDropdown && dropdownMatches.length > 0 && (
            <div className="search-dropdown-menu">
              <div className="dropdown-label">Suggestions ({dropdownMatches.length})</div>
              {dropdownMatches.map(item => (
                <div
                  key={item._id}
                  className="dropdown-item-row"
                  onClick={() => {
                    setShowDropdown(false);
                    navigate(`/products/${item._id}`);
                  }}
                >
                  <img src={imgSrc(item.imageUrl)} alt="" className="dropdown-thumb" />
                  <div className="dropdown-info">
                    <strong className="dropdown-title">{item.name}</strong>
                    <small className="dropdown-category">{item.category}</small>
                  </div>
                  <span className="dropdown-price">{"₹"}{(item.price || 0).toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <select
          className="form-control filter-select"
          value={category}
          onChange={e => setCategory(e.target.value)}
        >
          <option value="">All Categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select
          className="form-control filter-select"
          value={sort}
          onChange={e => setSort(e.target.value)}
        >
          <option value="name">Sort: Featured</option>
          <option value="price-asc">Price: Low → High</option>
          <option value="price-desc">Price: High → Low</option>
          <option value="rating">Top Rated</option>
        </select>
      </div>

      {loading && <div className="center-loader"><div className="spinner" /></div>}

      {!loading && products.length === 0 && (
        <div className="empty-state premium-card">
          <div className="empty-icon">📦</div>
          <h3>No products found</h3>
          <p>Try adjusting your search criteria or filter options.</p>
          <button className="btn btn-ghost" onClick={() => { setSearchInput(""); setCategory(""); }}>
            Reset Filters
          </button>
        </div>
      )}

      <div className="products-grid">
        {products.map(p => {
          const inCart = cart.find(i => i._id === p._id);
          const cartQty = inCart ? inCart.qty : 0;
          return (
            <div key={p._id} onClick={() => navigate(`/products/${p._id}`)} style={{ cursor: "pointer" }}>
              <ProductCard
                product={p}
                cartQty={cartQty}
                onUpdateQty={updateQty}
                isSeller={isSeller}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ——— Product Detail ———
function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);

  const user = getUser();
  const isSeller = user?.role === "seller";
  const { cart, updateQty } = useCart();
  const inCart = cart.find(i => i._id === id);
  const cartQty = inCart ? inCart.qty : 0;

  useEffect(() => {
    fetch(`${API}/products/${id}`)
      .then(r => r.json())
      .then(d => { setProduct(d.product || d.data || d); setLoading(false); })
      .catch(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="center-loader"><div className="spinner" /></div>;
  if (!product) return <div className="page"><p>Product not found.</p></div>;

  const images = [product.imageUrl, ...(product.images || [])].filter(Boolean);
  if (images.length === 0) images.push(PLACEHOLDER);

  return (
    <div className="page">
      <button onClick={() => navigate(-1)} className="btn btn-ghost btn-sm" style={{ marginBottom: "20px" }}>
        ← Back to Catalog
      </button>
      <div className="detail-layout premium-card" style={{ padding: "32px" }}>
        <div className="detail-images">
          <img
            src={imgSrc(images[0])}
            alt={product.name}
            className="detail-main-img"
            onError={e => { e.target.src = PLACEHOLDER; }}
          />
          {images.length > 1 && (
            <div className="detail-thumbs">
              {images.map((img, i) => (
                <img
                  key={i}
                  src={imgSrc(img)}
                  alt=""
                  className="thumb"
                  onError={e => { e.target.src = PLACEHOLDER; }}
                />
              ))}
            </div>
          )}
        </div>
        <div className="detail-info">
          <span className="category-badge">{product.category}</span>
          <h1 className="detail-title">{product.name}</h1>
          <StarRating value={product.ratings?.average} count={product.ratings?.count} />
          <p className="detail-price">{"₹"}{(product.price || 0).toFixed(2)}</p>
          <p className="detail-desc">{product.description}</p>
          <p className="detail-stock">
            {product.stock > 0
              ? <span className="in-stock">✓ In Stock ({product.stock} units)</span>
              : <span className="no-stock">✗ Currently Out of Stock</span>}
          </p>
          {product.sku && <p className="detail-sku">SKU Code: {product.sku}</p>}

          {/* Conditional: Seller vs Customer buying actions */}
          {isSeller ? (
            <div className="seller-notice-box">
              ℹ️ You are viewing this item as a <strong>Seller</strong>. Manage your inventory and review customer orders in the{" "}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ marginLeft: "8px", verticalAlign: "middle" }}
                onClick={() => navigate("/seller")}
              >
                Seller Dashboard
              </button>
            </div>
          ) : (
            <div className="detail-actions">
              {cartQty > 0 ? (
                <div className="inline-cart-qty inline-cart-qty-lg">
                  <button
                    className="qty-btn qty-btn-lg"
                    title="Decrease"
                    onClick={() => updateQty(product, cartQty - 1)}
                  >
                    −
                  </button>
                  <span className="qty-num qty-num-lg">{cartQty} in Cart</span>
                  <button
                    className="qty-btn qty-btn-lg"
                    title="Increase"
                    onClick={() => updateQty(product, Math.min(product.stock || 99, cartQty + 1))}
                  >
                    +
                  </button>
                </div>
              ) : (
                <button
                  className="btn btn-primary"
                  disabled={product.stock === 0}
                  onClick={() => updateQty(product, 1)}
                >
                  {product.stock === 0 ? "Out of Stock" : "+ Add to Cart"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ——— Seller Products & Customer Orders Dashboard ———
function SellerProducts() {
  const user = getUser();
  const [activeTab, setActiveTab] = useState("inventory"); // 'inventory' | 'orders'
  
  // Inventory state
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: "", description: "", price: "", category: "", stock: "", imageUrl: "", sku: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Customer Orders state
  const [sellerOrders, setSellerOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const fetchMyProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/products/seller/my`, { headers: authHeaders() });
      const data = await res.json();
      setProducts(data.products || data.data || []);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSellerOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await fetch(`${API}/orders/seller/orders`, { headers: authHeaders() });
      const data = await res.json();
      setSellerOrders(data.orders || data.data || []);
    } catch {
      setSellerOrders([]);
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    fetchMyProducts();
    fetchSellerOrders();
  }, [fetchMyProducts, fetchSellerOrders]);

  if (user?.role === "seller" && !user?.isVerified) {
    return (
      <div className="page">
        <div className="empty-state premium-card">
          <div className="empty-icon">⏳</div>
          <h3>Account Pending Admin Verification</h3>
          <p>Your seller registration is under review. An administrator will verify your credentials soon.</p>
          <p>Registered GSTN: <strong>{user.gstn || "N/A"}</strong></p>
        </div>
      </div>
    );
  }

  const openAdd = () => {
    setForm({ name: "", description: "", price: "", category: "", stock: "", imageUrl: "", sku: "" });
    setModal("add");
    setError("");
  };

  const openEdit = (p) => {
    setForm({
      name: p.name,
      description: p.description,
      price: String(p.price),
      category: p.category,
      stock: String(p.stock),
      imageUrl: p.imageUrl || "",
      sku: p.sku || ""
    });
    setModal(p);
    setError("");
  };

  const handleSave = async () => {
    if (!form.name || !form.price || !form.category) {
      setError("Name, price & category are required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const isEdit = modal && modal !== "add";
      const url = isEdit ? `${API}/products/${modal._id}` : `${API}/products`;
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({
          ...form,
          price: Number(form.price),
          stock: Number(form.stock || 0)
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to save product");
      fetchMyProducts();
      setModal(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this product?")) return;
    await fetch(`${API}/products/${id}`, { method: "DELETE", headers: authHeaders() });
    fetchMyProducts();
  };

  return (
    <div className="page">
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px" }}>
        <div>
          <h1 className="page-title">Seller Hub</h1>
          <p className="page-subtitle">Manage inventory and fulfill customer orders</p>
        </div>
        {activeTab === "inventory" && (
          <button className="btn btn-primary" onClick={openAdd}>+ Add New Product</button>
        )}
      </div>

      {/* Seller Tabs: Inventory vs Customer Orders */}
      <div className="seller-tabs-bar">
        <button
          className={`seller-tab-btn ${activeTab === "inventory" ? "active" : ""}`}
          onClick={() => setActiveTab("inventory")}
        >
          📦 My Inventory ({products.length})
        </button>
        <button
          className={`seller-tab-btn ${activeTab === "orders" ? "active" : ""}`}
          onClick={() => {
            setActiveTab("orders");
            fetchSellerOrders();
          }}
        >
          📋 Customer Orders ({sellerOrders.length})
        </button>
      </div>

      {/* TAB 1: Inventory Management */}
      {activeTab === "inventory" && (
        <>
          {loading && <div className="center-loader"><div className="spinner" /></div>}

          {!loading && products.length === 0 && (
            <div className="empty-state premium-card">
              <div className="empty-icon">📦</div>
              <h3>No products listed yet</h3>
              <p>Add your first product to start receiving customer orders!</p>
              <button className="btn btn-primary" onClick={openAdd}>+ Add First Product</button>
            </div>
          )}

          <div className="products-grid">
            {products.map(p => (
              <div key={p._id} className="seller-card premium-card">
                <img
                  src={imgSrc(p.imageUrl)}
                  alt={p.name}
                  className="seller-card-img"
                  onError={e => { e.target.src = PLACEHOLDER; }}
                />
                <div className="seller-card-body">
                  <h4>{p.name}</h4>
                  <p className="seller-card-meta">
                    <strong>{"₹"}{(p.price || 0).toFixed(2)}</strong> · Stock: {p.stock}
                  </p>
                  <div className="seller-card-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => openEdit(p)}>✏️ Edit</button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleDelete(p._id)}>🗑️ Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* TAB 2: Customer Orders Placed for Seller */}
      {activeTab === "orders" && (
        <>
          {loadingOrders && <div className="center-loader"><div className="spinner" /></div>}

          {!loadingOrders && sellerOrders.length === 0 && (
            <div className="empty-state premium-card">
              <div className="empty-icon">📋</div>
              <h3>No customer orders yet</h3>
              <p>Orders placed by customers for your products will automatically appear here!</p>
            </div>
          )}

          <div className="seller-orders-list">
            {sellerOrders.map(order => (
              <div key={order._id} className="seller-order-card premium-card">
                <div className="seller-order-header">
                  <div>
                    <span className="order-label">Order Ref</span>
                    <strong className="order-code">{order._id}</strong>
                    <span className="order-customer-email">👤 {order.userEmail || "Customer"}</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <span className="order-pay-tag">
                      {order.paymentMethod === "cod" ? "💵 COD" : "💳 Paid"}
                    </span>
                    <span className="badge badge-primary">{order.status}</span>
                  </div>
                </div>

                <div className="seller-order-items">
                  <h5>Items Ordered:</h5>
                  <div className="order-items-row">
                    {(order.items || []).map((it, idx) => (
                      <span key={idx} className="order-pill">
                        {it.name || "Product"} × {it.quantity} ({"₹"}{(it.price || 0).toFixed(2)})
                      </span>
                    ))}
                  </div>
                </div>

                <div className="seller-order-footer">
                  <div className="shipping-info">
                    <strong>Delivery To:</strong> {order.shippingAddress?.street}, {order.shippingAddress?.city}, {order.shippingAddress?.postalCode} ({order.shippingAddress?.country})
                  </div>
                  <div className="order-total-sum">
                    Total: <strong>{"₹"}{(order.totalAmount || 0).toFixed(2)}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Product Add / Edit Modal with Image Upload */}
      {modal !== null && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-box premium-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{modal === "add" ? "Add New Product" : "Edit Product Details"}</h3>
              <button className="modal-close" onClick={() => setModal(null)}>✕</button>
            </div>
            {error && <div className="alert alert-error" style={{ margin: "0 24px" }}>{error}</div>}
            <div className="modal-body">
              {/* Image Upload Box */}
              <div className="form-group">
                <label className="form-label">Product Image <small>(Upload from device)</small></label>
                <div className="file-upload-row">
                  <div className="file-upload-preview">
                    <img
                      src={imgSrc(form.imageUrl)}
                      alt="Product Preview"
                      className="file-upload-thumb"
                      onError={e => { e.target.src = PLACEHOLDER; }}
                    />
                  </div>
                  <div className="file-upload-actions">
                    <label className="btn-upload-file">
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
                        className="btn-remove-img"
                        onClick={() => setForm(p => ({ ...p, imageUrl: "" }))}
                      >
                        ✕ Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {[
                ["name", "Product Name", "text"],
                ["description", "Description", "text"],
                ["price", "Price (₹)", "number"],
                ["category", "Category", "text"],
                ["stock", "Stock Quantity", "number"],
                ["sku", "SKU (optional)", "text"]
              ].map(([f, label, type]) => (
                <div key={f} className="form-group">
                  <label className="form-label">{label}</label>
                  <input
                    className="form-control"
                    type={type}
                    value={form[f]}
                    onChange={e => setForm(p => ({ ...p, [f]: e.target.value }))}
                    placeholder={label}
                  />
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={saving} onClick={handleSave}>
                {saving ? "Saving..." : "Save Product"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ——— Main Products Router ———
export default function ProductsApp({ sellerMode }) {
  if (sellerMode) return <SellerProducts />;
  return (
    <Routes>
      <Route path="/" element={<ProductList />} />
      <Route path="/:id" element={<ProductDetail />} />
    </Routes>
  );
}
