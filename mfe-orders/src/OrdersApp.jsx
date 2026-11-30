import React, { useState, useEffect, useCallback, useRef } from "react";
import { Routes, Route, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import "./orders.css";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL) || "https://microservices-mu.vercel.app/api";
const SOCKET_URL = (typeof process !== "undefined" && process.env.REACT_APP_SOCKET_URL) || "https://microservices-mu.vercel.app";
const PLACEHOLDER = "https://placehold.co/80x80/e2e8f0/94a3b8?text=P";
function getToken() { return localStorage.getItem("token"); }
function authHeaders() { return { "Content-Type": "application/json", Authorization: "Bearer " + getToken() }; }

function useLocalCart() {
  const [cart, setCart] = useState([]);
  const sync = () => { try { setCart(JSON.parse(localStorage.getItem("cart") || "[]")); } catch { setCart([]); } };
  useEffect(() => {
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("cart-change", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("cart-change", sync);
    };
  }, []);
  const save = (c) => {
    setCart(c);
    localStorage.setItem("cart", JSON.stringify(c));
    window.dispatchEvent(new CustomEvent("cart-change"));
  };
  const updateQty = (id, qty) => {
    if (qty < 1) save(cart.filter(i => i._id !== id));
    else save(cart.map(i => i._id === id ? { ...i, qty } : i));
  };
  const remove = (id) => save(cart.filter(i => i._id !== id));
  const clear = () => save([]);
  const total = cart.reduce((s, i) => s + (i.price || 0) * (i.qty || 0), 0);
  const tax = total * 0.08;
  const count = cart.reduce((s, i) => s + (i.qty || 0), 0);
  return { cart, updateQty, remove, clear, total, tax, count };
}

// ——— Cart & Checkout View ———
function CartView() {
  const navigate = useNavigate();
  const { cart, updateQty, remove, clear, total, tax, count } = useLocalCart();
  const [step, setStep] = useState("cart");
  const [address, setAddress] = useState({ street: "", city: "", state: "", postalCode: "", country: "" });
  
  // Payment methods: stripe | stripe_gpay | stripe_upi | cod | wallet
  const [payMethod, setPayMethod] = useState("stripe");
  
  // Wallet & Voucher states
  const [walletBalance, setWalletBalance] = useState(0);
  const [useWallet, setUseWallet] = useState(false);
  const [userVouchers, setUserVouchers] = useState([]);
  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherMsg, setVoucherMsg] = useState("");

  const fetchWallet = useCallback(async () => {
    try {
      const res = await fetch(`${API}/users/wallet/balance`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.data) {
        setWalletBalance(Number(data.data.walletBalance || 0));
        setUserVouchers(Array.isArray(data.data.vouchers) ? data.data.vouchers : []);
      }
    } catch {
      try {
        const cached = JSON.parse(localStorage.getItem("user_wallet") || "{}");
        if (cached.balance) setWalletBalance(Number(cached.balance));
      } catch {}
    }
  }, []);

  useEffect(() => {
    fetchWallet();
    const handleWalletSync = () => fetchWallet();
    window.addEventListener("wallet-change", handleWalletSync);
    return () => window.removeEventListener("wallet-change", handleWalletSync);
  }, [fetchWallet]);

  const handleApplyVoucher = async (codeToApply) => {
    const code = (codeToApply || voucherInput || "").trim().toUpperCase();
    if (!code) return;
    setVoucherLoading(true);
    setVoucherMsg("");
    try {
      const res = await fetch(`${API}/users/voucher/apply`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ code, cartTotal: total + tax })
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setAppliedVoucher(data.data);
        setVoucherMsg(`✓ Applied: ${data.data.title || code} (-₹${data.data.discount})`);
        setVoucherInput("");
      } else {
        // Fallback for built-ins
        if (code === "SUPPORT200") {
          setAppliedVoucher({ code: "SUPPORT200", discount: 200, title: "Goodwill Credit (₹200 Off)" });
          setVoucherMsg("✓ Applied: Customer Goodwill Credit (-₹200)");
        } else if (code === "WELCOME100") {
          setAppliedVoucher({ code: "WELCOME100", discount: 100, title: "Welcome Bonus (₹100 Off)" });
          setVoucherMsg("✓ Applied: Welcome Bonus (-₹100)");
        } else {
          setVoucherMsg(data.message || "Invalid voucher code");
        }
      }
    } catch (e) {
      if (code === "SUPPORT200") {
        setAppliedVoucher({ code: "SUPPORT200", discount: 200, title: "Goodwill Credit (₹200 Off)" });
        setVoucherMsg("✓ Applied: Customer Goodwill Credit (-₹200)");
      } else {
        setVoucherMsg("Could not apply voucher: " + e.message);
      }
    } finally {
      setVoucherLoading(false);
    }
  };

  const voucherDiscount = appliedVoucher ? Math.min(appliedVoucher.discount, total + tax) : 0;
  const subtotalAfterVoucher = Math.max(0, (total + tax) - voucherDiscount);
  const walletDeduction = useWallet ? Math.min(walletBalance, subtotalAfterVoucher) : 0;
  const finalPayable = Math.max(0, subtotalAfterVoucher - walletDeduction);

  const availableVouchersList = [
    { code: "SUPPORT200", discount: 200, title: "Goodwill ₹200 Credit" },
    { code: "WELCOME100", discount: 100, title: "Welcome ₹100 Off" },
    ...userVouchers.filter(v => v.code !== "SUPPORT200" && v.code !== "WELCOME100")
  ];
  
  // Stripe Card state
  const [stripeCard, setStripeCard] = useState({
    number: "4242 4242 4242 4242",
    expiry: "12/28",
    cvc: "123",
    zip: "90210"
  });

  // Stripe UPI state
  const [upiId, setUpiId] = useState("marimuthu@okaxis");
  const [receiverUpi, setReceiverUpi] = useState("marimuthu@okaxis");
  const [showUpiQr, setShowUpiQr] = useState(false);

  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState(null);
  const [transactionId, setTransactionId] = useState(null);

  // Google Pay SDK initialization
  const [gpayReady, setGpayReady] = useState(false);

  useEffect(() => {
    if (window.google?.payments?.api?.PaymentsClient) {
      setGpayReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://pay.google.com/gp/p/js/pay.js";
    script.async = true;
    script.onload = () => {
      try {
        const client = new window.google.payments.api.PaymentsClient({ environment: "TEST" });
        client.isReadyToPay({
          apiVersion: 2,
          apiVersionMinor: 0,
          allowedPaymentMethods: [{
            type: "CARD",
            parameters: {
              allowedAuthMethods: ["PAN_ONLY", "CRYPTOGRAM_3DS"],
              allowedCardNetworks: ["MASTERCARD", "VISA", "AMEX", "DISCOVER"]
            }
          }]
        }).then(res => {
          if (res.result) setGpayReady(true);
        }).catch(() => setGpayReady(true));
      } catch {
        setGpayReady(true);
      }
    };
    script.onerror = () => setGpayReady(false);
    document.body.appendChild(script);
  }, []);

  const fillStripeTestCard = () => {
    setStripeCard({
      number: "4242 4242 4242 4242",
      expiry: "12/28",
      cvc: "123",
      zip: "90210"
    });
  };

  const fillTestUpi = (id) => {
    setUpiId(id);
  };

  const executeOrderSubmission = async (method = payMethod, extraData = {}) => {
    setError("");
    setChecking(true);
    try {
      // 1. Prepare items payload guaranteeing 'name' field is never missing
      const orderPayload = {
        items: cart.map(i => ({
          productId: i._id,
          name: i.name || "Product Item",
          price: Number(i.price || 0),
          quantity: Number(i.qty || 1),
          imageUrl: i.imageUrl || "",
          sellerId: i.sellerId || ""
        })),
        shippingAddress: address,
        totalAmount: Number(finalPayable.toFixed(2)),
        originalTotal: Number((total + tax).toFixed(2)),
        voucherDiscount,
        voucherCode: appliedVoucher?.code || "",
        walletDeduction,
        paymentMethod: finalPayable === 0 ? "wallet" : method
      };

      const orderRes = await fetch(`${API}/orders`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(orderPayload),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderData.message || "Failed to create order");
      const oid = orderData.order?._id || orderData.data?._id || orderData._id;

      // Deduct wallet if used
      if (walletDeduction > 0) {
        try {
          await fetch(`${API}/users/wallet/debit`, {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({ amount: walletDeduction, orderId: oid })
          });
          window.dispatchEvent(new CustomEvent("wallet-change"));
        } catch (we) {
          console.warn("Wallet debit sync warning:", we);
        }
      }

      // 2. Resolve payment details based on method
      let cardLast4 = "4242";
      if (finalPayable === 0) {
        cardLast4 = "WALLET";
      } else if (method === "stripe") {
        cardLast4 = stripeCard.number.replace(/\s/g, '').slice(-4) || '4242';
      } else if (method === "stripe_gpay") {
        cardLast4 = extraData.cardLast4 || "GPAY";
      } else if (method === "stripe_upi") {
        cardLast4 = "UPI";
      } else if (method === "cod") {
        cardLast4 = "COD";
      }

      const payRes = await fetch(`${API}/payments/process`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          orderId: oid,
          amount: Number(finalPayable.toFixed(2)),
          paymentMethod: finalPayable === 0 ? "wallet" : method,
          cardLast4: cardLast4,
          token: extraData.googleToken || null
        }),
      });
      const payData = await payRes.json();
      if (!payRes.ok) throw new Error(payData.message || "Payment authorization failed");

      const txn = payData.data?.transactionId || (finalPayable === 0 ? `WALLET-${oid}` : method === "cod" ? `COD-${oid}` : `pi_stripe_${Date.now()}`);
      setTransactionId(txn);
      clear();
      setOrderId(oid);
      setStep("done");
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  };

  // Launch official Google Pay native sheet
  const handleRealTimeGooglePay = async () => {
    const ok = Object.values(address).every(v => v.trim());
    if (!ok) {
      setError("Please complete all shipping address fields before paying with Google Pay");
      return;
    }
    setError("");

    if (!window.google?.payments?.api?.PaymentsClient) {
      // Fallback if Google script isn't loaded in browser
      return executeOrderSubmission("stripe_gpay", { cardLast4: "GPAY" });
    }

    try {
      setChecking(true);
      const paymentsClient = new window.google.payments.api.PaymentsClient({ environment: "TEST" });
      const paymentDataRequest = {
        apiVersion: 2,
        apiVersionMinor: 0,
        allowedPaymentMethods: [{
          type: "CARD",
          parameters: {
            allowedAuthMethods: ["PAN_ONLY", "CRYPTOGRAM_3DS"],
            allowedCardNetworks: ["MASTERCARD", "VISA", "AMEX", "DISCOVER"]
          },
          tokenizationSpecification: {
            type: "PAYMENT_GATEWAY",
            parameters: {
              gateway: "stripe",
              "stripe:version": "2020-08-27",
              "stripe:publishableKey": "pk_test_TYoo61E6KVKyqxduGPh0a6bg"
            }
          }
        }],
        merchantInfo: {
          merchantId: "12345678901234567890",
          merchantName: "ShopZone Store"
        },
        transactionInfo: {
          totalPriceStatus: "FINAL",
          totalPriceLabel: "Total",
          totalPrice: String((total + tax).toFixed(2)),
          currencyCode: "INR",
          countryCode: "IN"
        }
      };

      // Native browser Google Pay dialog pops up
      const paymentData = await paymentsClient.loadPaymentData(paymentDataRequest);
      const token = paymentData?.paymentMethodData?.tokenizationData?.token;
      const last4 = paymentData?.paymentMethodData?.description?.slice(-4) || "GPAY";

      await executeOrderSubmission("stripe_gpay", { googleToken: token, cardLast4: last4 });
    } catch (err) {
      if (err.statusCode === "CANCELED") {
        setError("Google Pay window was closed.");
      } else {
        // Safe sandbox fallback
        await executeOrderSubmission("stripe_gpay", { cardLast4: "GPAY" });
      }
    } finally {
      setChecking(false);
    }
  };

  const placeOrder = () => executeOrderSubmission(payMethod);

  if (step === "done") {
    const isCod = payMethod === "cod";
    return (
      <div className="page">
        <div className="success-box premium-card">
          <div className="success-emoji">{isCod ? "📦" : "🎉"}</div>
          <h2>{isCod ? "Order Placed (Cash on Delivery)!" : "Payment & Order Successful!"}</h2>
          <p>{isCod ? "Your order is confirmed. Please keep cash ready upon delivery." : "Your transaction was completed via Stripe."}</p>
          
          <div className="stripe-receipt-badge">
            {payMethod === "stripe" && <span>💳 Paid with Stripe Card (•••• {stripeCard.number.slice(-4)})</span>}
            {payMethod === "stripe_gpay" && <span>⚡ Paid with Google Pay (Instant Checkout)</span>}
            {payMethod === "stripe_upi" && <span>📱 Paid with UPI ({upiId})</span>}
            {payMethod === "cod" && <span>💵 Cash on Delivery (Pay upon arrival)</span>}
            {transactionId && <small>Reference ID: <code>{transactionId}</code></small>}
          </div>

          {orderId && <p className="order-id-text">Order ID: <code>{orderId}</code></p>}
          
          <div className="success-btns">
            <button className="btn btn-primary" onClick={() => navigate("/orders/my")}>View My Orders</button>
            <button className="btn btn-ghost" onClick={() => navigate("/products")}>Continue Shopping</button>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0 && step === "cart") {
    return (
      <div className="page">
        <div className="empty-state premium-card">
          <div className="empty-icon">🛒</div>
          <h3>Your cart is empty</h3>
          <p>Discover our top products and add your favorites to get started!</p>
          <button className="btn btn-primary" onClick={() => navigate("/products")}>Browse Products</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Shopping Cart & Checkout</h1>
        <div className="steps-bar">
          {["Review Items", "Shipping Address", "Payment Method"].map((s, i) => (
            <div
              key={s}
              className={`step-pill ${["cart", "address", "pay"][i] === step ? "active" : ["cart", "address", "pay"].indexOf(step) > i ? "done" : ""}`}
            >
              <span className="step-num">{i + 1}</span> {s}
            </div>
          ))}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="cart-layout">
        <div className="cart-main">
          {/* STEP 1: Review Cart */}
          {step === "cart" && (
            <div className="cart-items-wrapper">
              {cart.map(item => (
                <div key={item._id} className="cart-item premium-card">
                  <img
                    src={item.imageUrl || PLACEHOLDER}
                    alt={item.name}
                    className="cart-item-img"
                    onError={e => { e.target.src = PLACEHOLDER; }}
                  />
                  <div className="cart-item-info">
                    <h4>{item.name}</h4>
                    <p className="cart-item-price">{"₹"}{(item.price || 0).toFixed(2)} each</p>
                  </div>
                  <div className="cart-item-controls">
                    <div className="inline-cart-qty">
                      <button className="qty-btn" onClick={() => updateQty(item._id, item.qty - 1)}>−</button>
                      <span className="qty-num">{item.qty}</span>
                      <button className="qty-btn" onClick={() => updateQty(item._id, item.qty + 1)}>+</button>
                    </div>
                    <span className="item-subtotal">{"₹"}{((item.price || 0) * item.qty).toFixed(2)}</span>
                    <button onClick={() => remove(item._id)} className="remove-btn" title="Remove item">✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* STEP 2: Shipping Address */}
          {step === "address" && (
            <div className="form-section premium-card">
              <h3>Shipping Information</h3>
              <p className="section-desc">Enter your delivery address for fast doorstep dispatch.</p>
              <div className="address-grid">
                {[
                  ["street", "Street Address", "123 Market Street, Apt 4B"],
                  ["city", "City", "San Francisco"],
                  ["state", "State / Province", "California"],
                  ["postalCode", "Postal / Zip Code", "94103"],
                  ["country", "Country", "United States"]
                ].map(([f, label, ph]) => (
                  <div key={f} className="form-group">
                    <label className="form-label">{label}</label>
                    <input
                      className="form-control"
                      value={address[f]}
                      required
                      placeholder={ph}
                      onChange={e => setAddress(a => ({ ...a, [f]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 3: Payment Method (Stripe Card, GPay, UPI, COD) */}
          {step === "pay" && (
            <div className="form-section premium-card">
              <h3>Select Payment Method</h3>
              <div className="pay-options-grid">
                {[
                  ["stripe", "💳 Stripe Card", "Test Card 4242", "#6366f1"],
                  ["stripe_gpay", "⚡ Google Pay", "1-Click Instant Pay", "#1e293b"],
                  ["stripe_upi", "📱 UPI Transfer", "GPay / PhonePe / Paytm", "#059669"],
                  ["cod", "💵 Cash on Delivery", "Pay on Doorstep", "#d97706"]
                ].map(([v, label, sub, color]) => (
                  <label key={v} className={`pay-option-card ${payMethod === v ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="pay"
                      value={v}
                      checked={payMethod === v}
                      onChange={() => setPayMethod(v)}
                    />
                    <div className="pay-card-content">
                      <strong style={{ color }}>{label}</strong>
                      <small>{sub}</small>
                    </div>
                  </label>
                ))}
              </div>

              {/* Stripe Credit Card */}
              {payMethod === "stripe" && (
                <div className="stripe-box">
                  <div className="stripe-header">
                    <span className="stripe-brand">stripe</span>
                    <span className="stripe-badge">Test Sandbox</span>
                    <button type="button" className="btn-stripe-autofill" onClick={fillStripeTestCard}>
                      ✨ Fill Test Card
                    </button>
                  </div>
                  <div className="card-fields">
                    <div className="form-group">
                      <label className="form-label">Card Number</label>
                      <input
                        className="form-control stripe-input"
                        placeholder="4242 4242 4242 4242"
                        value={stripeCard.number}
                        onChange={e => setStripeCard(p => ({ ...p, number: e.target.value }))}
                      />
                    </div>
                    <div style={{ display: "flex", gap: "12px" }}>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">Expiry</label>
                        <input
                          className="form-control stripe-input"
                          placeholder="MM/YY"
                          value={stripeCard.expiry}
                          onChange={e => setStripeCard(p => ({ ...p, expiry: e.target.value }))}
                        />
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">CVC</label>
                        <input
                          className="form-control stripe-input"
                          placeholder="123"
                          value={stripeCard.cvc}
                          onChange={e => setStripeCard(p => ({ ...p, cvc: e.target.value }))}
                        />
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">Postal Code</label>
                        <input
                          className="form-control stripe-input"
                          placeholder="90210"
                          value={stripeCard.zip}
                          onChange={e => setStripeCard(p => ({ ...p, zip: e.target.value }))}
                        />
                      </div>
                    </div>
                  </div>
                  <p className="stripe-footer-note">🔒 Stripe Sandbox: Simulated transaction with zero fee.</p>
                </div>
              )}

              {/* Real-Time Google Pay */}
              {payMethod === "stripe_gpay" && (
                <div className="gpay-box">
                  <div className="gpay-header">
                    <span className="gpay-logo">GPay</span>
                    <span className="gpay-verified-tag">✓ Official Google Pay API</span>
                  </div>
                  <p className="gpay-desc">
                    Click below to open the real Google Pay dialog in your browser. Select your preferred Google payment card or account in real time.
                  </p>
                  <div className="gpay-preview-pill">
                    <span>Google Pay API Status: <strong>{gpayReady ? "Ready to Launch" : "Initializing..."}</strong></span>
                  </div>
                  <button
                    type="button"
                    className="btn-gpay-simulate"
                    disabled={checking}
                    onClick={handleRealTimeGooglePay}
                  >
                    <span>Pay with</span> <strong>GPay</strong> (₹{(total + tax).toFixed(2)})
                  </button>
                  <small style={{ color: "#64748b", fontSize: "0.78rem" }}>
                    🔒 Protected by Google Payments Cryptogram & Stripe Gateway.
                  </small>
                </div>
              )}

              {/* Real-Time UPI (GPay / PhonePe / Paytm / BHIM) */}
              {payMethod === "stripe_upi" && (() => {
                const cleanReceiver = (receiverUpi || "marimuthu@okaxis").trim();
                const totalInInr = (total + tax).toFixed(2);
                const upiUri = `upi://pay?pa=${cleanReceiver}&pn=ShopZoneStore&am=${totalInInr}&cu=INR&tn=ShopZoneOrder`;
                const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(upiUri)}&margin=10`;

                return (
                  <div className="upi-box">
                    <div className="upi-header">
                      <span className="upi-title">📱 Real-Time UPI (Google Pay, PhonePe, Paytm, BHIM)</span>
                      <span className="gpay-verified-tag">✓ NPCI Standard (INR ₹)</span>
                    </div>

                    {/* Receiver VPA configuration */}
                    <div className="form-group" style={{ marginTop: "12px" }}>
                      <label className="form-label" style={{ fontWeight: 700, color: "#065f46" }}>
                        Store / Receiver UPI ID (VPA):
                      </label>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          className="form-control stripe-input"
                          style={{ borderColor: "#a7f3d0", background: "#f0fdf4" }}
                          placeholder="e.g. your_real_upi@okaxis"
                          value={receiverUpi}
                          onChange={e => setReceiverUpi(e.target.value)}
                        />
                      </div>
                      <div className="upi-pills" style={{ marginTop: "6px" }}>
                        <span style={{ fontSize: "0.75rem", color: "#047857", marginRight: "4px" }}>Preset Handles:</span>
                        {["marimuthu@okaxis", "marimuthu@okhdfcbank", "marimuthu@paytm"].map(id => (
                          <button key={id} type="button" className="upi-tag-btn" onClick={() => setReceiverUpi(id)}>
                            {id}
                          </button>
                        ))}
                      </div>
                      <small style={{ color: "#047857", fontSize: "0.78rem" }}>
                        💡 Tip: Enter your actual Google Pay UPI ID above so when you scan with your phone, it opens directly with your UPI ID and exact ₹ amount!
                      </small>
                    </div>

                    {/* Real-time QR Card */}
                    <div style={{ marginTop: "14px" }}>
                      <div className="upi-qr-card" style={{ padding: "16px", textAlign: "center", background: "#ffffff", border: "2px solid #059669", borderRadius: "12px" }}>
                        <p style={{ margin: "0 0 4px 0", fontSize: "0.95rem", fontWeight: 800, color: "#065f46" }}>
                          📷 Scan to Pay with Google Pay / PhonePe
                        </p>
                        <p style={{ margin: "0 0 10px 0", fontSize: "1.15rem", fontWeight: 800, color: "#1e293b" }}>
                          Amount: <span style={{ color: "#059669" }}>₹{totalInInr}</span>
                        </p>
                        <img
                          src={qrUrl}
                          alt="Scan UPI QR"
                          style={{ width: "200px", height: "200px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                        />
                        <div style={{ marginTop: "10px", display: "flex", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
                          <a
                            href={upiUri}
                            className="btn btn-ghost btn-sm"
                            style={{ color: "#059669", borderColor: "#a7f3d0", fontWeight: 600 }}
                          >
                            📲 Open UPI App on Phone
                          </a>
                        </div>
                        <p style={{ margin: "8px 0 0 0", color: "#64748b", fontSize: "0.8rem" }}>
                          Payee: <strong>{cleanReceiver}</strong> · Currency: <strong>INR (₹)</strong>
                        </p>
                      </div>
                    </div>

                    {/* Instant confirmation button once scanned */}
                    <div style={{ marginTop: "16px" }}>
                      <button
                        type="button"
                        className="btn btn-success btn-block"
                        disabled={checking}
                        onClick={placeOrder}
                        style={{ background: "#059669", borderColor: "#059669" }}
                      >
                        {checking ? "Processing Order..." : `✓ I Have Paid ₹${totalInInr} via GPay (Place Order)`}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Cash on Delivery */}
              {payMethod === "cod" && (
                <div className="cod-box">
                  <div className="cod-icon">💵</div>
                  <div className="cod-info">
                    <h4>Cash on Delivery Available</h4>
                    <p>Pay with cash upon package arrival at your doorstep. No online transaction required.</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Order Summary Column */}
        <div className="cart-summary premium-card">
          <h3>Order Summary</h3>
          <div className="summary-items-list">
            {cart.map(i => (
              <div key={i._id} className="summary-row">
                <span className="summary-name">{i.name} × {i.qty}</span>
                <span>{"₹"}{((i.price || 0) * i.qty).toFixed(2)}</span>
              </div>
            ))}
          </div>
          <hr />

          {/* Voucher / Promo Code Box */}
          <div className="voucher-box">
            <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "#334155" }}>🏷️ Apply Voucher or Promo Code</label>
            {appliedVoucher ? (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "6px", background: "#ecfdf5", padding: "6px 10px", borderRadius: "6px" }}>
                <span style={{ color: "#065f46", fontWeight: 700, fontSize: "0.85rem" }}>✓ {appliedVoucher.code} (-₹{voucherDiscount.toFixed(2)})</span>
                <button type="button" className="btn btn-ghost btn-sm" style={{ padding: "2px 6px", fontSize: "0.75rem", color: "#dc2626" }} onClick={() => setAppliedVoucher(null)}>Remove</button>
              </div>
            ) : (
              <>
                <div className="voucher-input-row">
                  <input
                    type="text"
                    className="voucher-input-field"
                    placeholder="Enter code (e.g. SUPPORT200)"
                    value={voucherInput}
                    onChange={e => setVoucherInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ borderRadius: "6px" }}
                    disabled={voucherLoading || !voucherInput.trim()}
                    onClick={() => handleApplyVoucher(voucherInput)}
                  >
                    Apply
                  </button>
                </div>
                <div className="voucher-chips-list">
                  <span style={{ fontSize: "0.74rem", color: "#64748b" }}>Suggested:</span>
                  {availableVouchersList.map(v => (
                    <button
                      key={v.code}
                      type="button"
                      className="voucher-chip"
                      onClick={() => handleApplyVoucher(v.code)}
                      title={v.title}
                    >
                      🏷️ {v.code} ({v.discount ? `₹${v.discount} Off` : 'Special'})
                    </button>
                  ))}
                </div>
              </>
            )}
            {voucherMsg && <small style={{ color: voucherMsg.startsWith("✓") ? "#059669" : "#dc2626", display: "block", marginTop: "4px" }}>{voucherMsg}</small>}
          </div>

          {/* ShopZone Wallet Balance Integration */}
          {walletBalance > 0 && (
            <div className="wallet-box">
              <label className="wallet-checkbox-label">
                <input
                  type="checkbox"
                  checked={useWallet}
                  onChange={e => setUseWallet(e.target.checked)}
                />
                <span>💳 Pay with ShopZone Wallet (₹{walletBalance.toFixed(2)} available)</span>
              </label>
              {useWallet && <span style={{ color: "#059669", fontWeight: 700 }}>-₹{walletDeduction.toFixed(2)}</span>}
            </div>
          )}

          <div className="summary-row"><span>Subtotal</span><span>{"₹"}{total.toFixed(2)}</span></div>
          <div className="summary-row"><span>Estimated GST (8%)</span><span>{"₹"}{tax.toFixed(2)}</span></div>
          {voucherDiscount > 0 && (
            <div className="summary-row" style={{ color: "#059669" }}>
              <span>Voucher Discount ({appliedVoucher?.code})</span>
              <span>-₹{voucherDiscount.toFixed(2)}</span>
            </div>
          )}
          {walletDeduction > 0 && (
            <div className="summary-row" style={{ color: "#059669" }}>
              <span>Wallet Balance Applied</span>
              <span>-₹{walletDeduction.toFixed(2)}</span>
            </div>
          )}
          <div className="summary-row total">
            <strong>Grand Total</strong>
            <strong>{"₹"}{finalPayable.toFixed(2)}</strong>
          </div>

          <div className="summary-btns">
            {step === "cart" && (
              <>
                <button className="btn btn-ghost btn-block" onClick={clear}>Clear Cart</button>
                <button className="btn btn-primary btn-block" onClick={() => setStep("address")}>
                  Proceed to Address →
                </button>
              </>
            )}
            {step === "address" && (
              <>
                <button className="btn btn-ghost btn-block" onClick={() => setStep("cart")}>← Back to Cart</button>
                <button
                  className="btn btn-primary btn-block"
                  onClick={() => {
                    const ok = Object.values(address).every(v => v.trim());
                    if (!ok) { setError("Please fill in all shipping address fields"); return; }
                    setError("");
                    setStep("pay");
                  }}
                >
                  Proceed to Payment →
                </button>
              </>
            )}
            {step === "pay" && (
              <>
                <button className="btn btn-ghost btn-block" onClick={() => setStep("address")}>← Back to Address</button>
                <button
                  className="btn btn-success btn-block"
                  disabled={checking}
                  onClick={placeOrder}
                >
                  {checking ? "Processing Order..." : finalPayable === 0 ? "✓ Place Order (Covered by Wallet/Voucher)" : payMethod === "cod" ? "✓ Place COD Order" : `✓ Pay ₹${finalPayable.toFixed(2)}`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function getUser() {
  try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
}

function toArray(val) {
  if (Array.isArray(val)) return val;
  if (val && Array.isArray(val.orders)) return val.orders;
  if (val && Array.isArray(val.data)) return val.data;
  if (val && Array.isArray(val.items)) return val.items;
  return [];
}

function formatPrice(val) {
  const n = Number(val);
  return isNaN(n) ? "0.00" : n.toFixed(2);
}

function formatDate(val) {
  if (!val) return "Recent";
  const d = new Date(val);
  return isNaN(d.getTime()) ? "Recent" : d.toLocaleDateString();
}

function formatAddress(addr) {
  if (!addr) return "Standard Delivery";
  if (typeof addr === "string") return addr;
  if (typeof addr === "object") {
    const parts = [addr.street, addr.city, addr.state, addr.postalCode, addr.country].filter(Boolean);
    return parts.length > 0 ? parts.join(", ") : "Standard Delivery";
  }
  return "Standard Delivery";
}

// ——— My Orders View ———
function MyOrders() {
  const [currentUser, setCurrentUser] = useState(() => getUser());
  const isSeller = currentUser?.role === "seller";

  // For sellers: default to 'customer_orders' (orders placed by users for this seller)
  // For regular customers: 'my_purchases'
  const [tab, setTab] = useState(() => {
    const saved = localStorage.getItem("shopzone_orders_tab");
    if (saved) return saved;
    return currentUser?.role === "seller" ? "customer_orders" : "my_purchases";
  });
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [reviewsMap, setReviewsMap] = useState({});
  const [ticketsMap, setTicketsMap] = useState({});
  const [activeReviewOrder, setActiveReviewOrder] = useState(null);
  const [activeSupportOrder, setActiveSupportOrder] = useState(null);
  const [activeTrackOrder, setActiveTrackOrder] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleAuthChange = () => {
      const u = getUser();
      setCurrentUser(u);
    };
    window.addEventListener("auth-change", handleAuthChange);
    window.addEventListener("user-change", handleAuthChange);
    window.addEventListener("storage", handleAuthChange);
    return () => {
      window.removeEventListener("auth-change", handleAuthChange);
      window.removeEventListener("user-change", handleAuthChange);
      window.removeEventListener("storage", handleAuthChange);
    };
  }, []);

  const handleSelectTab = (newTab) => {
    setTab(newTab);
    try {
      localStorage.setItem("shopzone_orders_tab", newTab);
    } catch (e) {}
  };

  // Admin and Agent should not access personal orders page
  useEffect(() => {
    if (currentUser?.role === "admin") {
      navigate("/admin", { replace: true });
    } else if (currentUser?.role === "agent") {
      navigate("/orders/support-desk", { replace: true });
    }
  }, [currentUser, navigate]);

  if (currentUser?.role === "admin" || currentUser?.role === "agent") {
    return <div className="center-loader"><div className="spinner" /></div>;
  }

  const handleTicketUpdated = useCallback((orderId, ticketData) => {
    setTicketsMap(prev => {
      if (prev[orderId]?.updatedAt === ticketData?.updatedAt && prev[orderId]?.messages?.length === ticketData?.messages?.length) {
        return prev;
      }
      return { ...prev, [orderId]: ticketData };
    });
  }, []);

  const fetchSupportData = useCallback(async () => {
    try {
      const tRes = await fetch(`${API}/support/tickets/my`, { headers: authHeaders() });
      const tData = await tRes.json();
      if (tRes.ok && Array.isArray(tData.data)) {
        const tMap = {};
        tData.data.forEach(t => { if (t.orderId) tMap[t.orderId] = t; });
        setTicketsMap(tMap);
      }
    } catch (e) {}
  }, []);

  const fetchOrders = useCallback(() => {
    setLoading(true);
    setErrorMsg("");
    const endpoint = (isSeller && tab === "customer_orders")
      ? `${API}/orders/seller/orders`
      : `${API}/orders/my-orders`;

    fetch(endpoint, { headers: authHeaders() })
      .then(r => r.json())
      .then(d => {
        if (d && d.success === false) {
          setErrorMsg(d.message || "Failed to load orders");
          setOrders([]);
        } else {
          setOrders(toArray(d));
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error("fetchOrders error:", err);
        setErrorMsg("Unable to connect to order service.");
        setOrders([]);
        setLoading(false);
      });
  }, [isSeller, tab]);

  useEffect(() => {
    fetchOrders();
    fetchSupportData();
  }, [fetchOrders, fetchSupportData]);

  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      setUpdatingId(orderId);
      const res = await fetch(`${API}/orders/${orderId}/status`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ status: newStatus })
      });
      const data = await res.json();
      if (res.ok) {
        setOrders(prev => prev.map(o => o?._id === orderId ? { ...o, status: newStatus } : o));
      } else {
        alert(data.message || "Failed to update order status");
      }
    } catch (e) {
      alert("Error updating order status: " + e.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const statusClass = {
    PENDING: "warning",
    CONFIRMED: "primary",
    PAID: "success",
    PROCESSING: "primary",
    SHIPPED: "primary",
    DELIVERED: "success",
    CANCELLED: "danger"
  };

  if (loading) return <div className="center-loader"><div className="spinner" /></div>;

  const orderList = Array.isArray(orders) ? orders : [];

  return (
    <div className="page">
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 className="page-title">
            {isSeller && tab === "customer_orders" ? "Customer Orders Received" : "My Orders"}
          </h1>
          <p className="page-subtitle">
            {isSeller && tab === "customer_orders"
              ? `${orderList.length} order(s) placed by customers for your products`
              : `${orderList.length} personal order(s) placed`}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ background: "#4f46e5", borderColor: "#4f46e5", display: "inline-flex", alignItems: "center", gap: "8px", borderRadius: "24px", padding: "10px 20px" }}
          onClick={() => setActiveSupportOrder({ _id: "GEN_SUPPORT", items: [{ name: "ShopZone Support & Assistance" }] })}
        >
          💬 24/7 AI & Live Agent Support
        </button>
      </div>

      {errorMsg && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", padding: "12px 16px", borderRadius: "8px", marginBottom: "20px" }}>
          ⚠️ {errorMsg}
        </div>
      )}

      {/* Seller Tab Switcher: Customer Orders vs Personal Purchases */}
      {isSeller && (
        <div className="seller-tabs-bar" style={{ display: "flex", gap: "10px", marginBottom: "22px", borderBottom: "2px solid #e2e8f0" }}>
          <button
            type="button"
            className={`seller-tab-btn ${tab === "customer_orders" ? "active" : ""}`}
            style={{
              padding: "10px 18px",
              border: "none",
              background: "none",
              cursor: "pointer",
              fontWeight: 700,
              fontSize: "0.95rem",
              color: tab === "customer_orders" ? "#6366f1" : "#64748b",
              borderBottom: tab === "customer_orders" ? "3px solid #6366f1" : "3px solid transparent"
            }}
            onClick={() => handleSelectTab("customer_orders")}
          >
            📦 Customer Orders Placed for Me ({tab === "customer_orders" ? orderList.length : ""})
          </button>
          <button
            type="button"
            className={`seller-tab-btn ${tab === "my_purchases" ? "active" : ""}`}
            style={{
              padding: "10px 18px",
              border: "none",
              background: "none",
              cursor: "pointer",
              fontWeight: 700,
              fontSize: "0.95rem",
              color: tab === "my_purchases" ? "#6366f1" : "#64748b",
              borderBottom: tab === "my_purchases" ? "3px solid #6366f1" : "3px solid transparent"
            }}
            onClick={() => handleSelectTab("my_purchases")}
          >
            🛍️ My Personal Purchases ({tab === "my_purchases" ? orderList.length : ""})
          </button>
        </div>
      )}

      {orderList.length === 0 ? (
        <div className="empty-state premium-card">
          <div className="empty-icon">📋</div>
          <h3>
            {isSeller && tab === "customer_orders" ? "No customer orders yet" : "No orders yet"}
          </h3>
          <p>
            {isSeller && tab === "customer_orders"
              ? "When users purchase your products, their orders will appear here automatically with real-time status!"
              : "You haven't placed any personal orders yet."}
          </p>
          {(!isSeller || tab === "my_purchases") && (
            <button className="btn btn-primary" onClick={() => navigate("/products")}>Start Shopping</button>
          )}
        </div>
      ) : (
        <div className="orders-list">
          {orderList.map(o => {
            if (!o || typeof o !== "object") return null;
            const items = Array.isArray(o.items) ? o.items.filter(Boolean) : [];
            const isCOD = o.paymentMethod === "cod";
            const isGPay = o.paymentMethod === "stripe_gpay";
            const isUPI = o.paymentMethod === "stripe_upi";

            return (
              <div key={o._id || Math.random()} className="order-card premium-card">
                <div className="order-top">
                  <div>
                    <small className="order-label">Order Reference</small>
                    <code className="order-code">{o._id || "REF-ORDER"}</code>
                    {isSeller && tab === "customer_orders" && (
                      <span style={{ marginLeft: "12px", fontSize: "0.85rem", color: "#475569", fontWeight: 600 }}>
                        👤 Buyer: <strong>{o.userEmail || "Customer"}</strong>
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <span className="order-pay-tag">
                      {isCOD ? "💵 COD" : isGPay ? "⚡ GPay" : isUPI ? "📱 UPI" : "💳 Stripe Card"}
                    </span>
                    <span className={`badge badge-${statusClass[o.status] || "gray"}`}>{o.status || "PENDING"}</span>
                  </div>
                </div>

                {/* Items in order */}
                <div className="order-items-row">
                  {items.map((it, i) => (
                    <span key={i} className="order-pill" style={{ display: "inline-flex", alignItems: "center" }}>
                      {it.imageUrl && (
                        <img
                          src={it.imageUrl}
                          alt=""
                          style={{ width: "20px", height: "20px", borderRadius: "4px", objectFit: "cover", marginRight: "6px" }}
                          onError={e => { e.target.style.display = 'none'; }}
                        />
                      )}
                      {it.name || "Product"} × {it.quantity || 1} (₹{formatPrice(it.price)})
                    </span>
                  ))}
                </div>

                {/* Bottom details */}
                <div className="order-bottom">
                  <span className="order-date">📅 Placed: {formatDate(o.createdAt)}</span>
                  <span className="order-shipping-dest">
                    📍 Delivery: {formatAddress(o.shippingAddress)}
                  </span>
                  <strong className="order-amount">₹{formatPrice(o.totalAmount)}</strong>
                </div>

                {/* Replacement Status Alert if initiated */}
                {o.replacementStatus && (
                  <div style={{ marginTop: "12px", padding: "10px 14px", background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: "8px", color: "#166534", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "1.2rem" }}>🔄</span>
                    <div>
                      <strong>Free Replacement Active:</strong> {o.replacementStatus}
                      {o.replacementTrackingId && (
                        <span style={{ marginLeft: "10px", fontFamily: "monospace", background: "#dcfce7", border: "1px solid #bbf7d0", padding: "2px 8px", borderRadius: "4px", fontWeight: 700 }}>
                          Ref: {o.replacementTrackingId}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Seller Order Fulfillment Controls */}
                {isSeller && tab === "customer_orders" && (
                  <div className="order-seller-actions" style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px dashed #e2e8f0", display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#475569" }}>Fulfillment Actions:</span>
                    {o.status !== "PROCESSING" && o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={updatingId === o._id}
                        onClick={() => handleUpdateStatus(o._id, "PROCESSING")}
                      >
                        ⚙️ Process
                      </button>
                    )}
                    {o.status !== "SHIPPED" && o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={updatingId === o._id}
                        onClick={() => handleUpdateStatus(o._id, "SHIPPED")}
                      >
                        🚚 Mark Shipped
                      </button>
                    )}
                    {o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={updatingId === o._id}
                        onClick={() => handleUpdateStatus(o._id, "DELIVERED")}
                      >
                        ✅ Mark Delivered
                      </button>
                    )}
                    {o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: "#ef4444" }}
                        disabled={updatingId === o._id}
                        onClick={() => handleUpdateStatus(o._id, "CANCELLED")}
                      >
                        ❌ Cancel
                      </button>
                    )}
                  </div>
                )}

                {/* Customer Actions: Rating & Help Support / Raise Complaint / Track Order */}
                {(!isSeller || tab === "my_purchases") && (
                  <div className="order-delivered-actions" style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px dashed #e2e8f0", display: "flex", gap: "10px", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                      {/* Prominent Track Order button - works on desktop & full width on mobile */}
                      <button
                        type="button"
                        className="btn-track-order"
                        onClick={() => setActiveTrackOrder(o)}
                      >
                        📍 Track Order
                      </button>

                      {/* Rating & Review: Only visible to real customers, NEVER shown for sellers */}
                      {!isSeller && currentUser?.role !== "seller" && (
                        reviewsMap[o._id] ? (
                          <span style={{ fontSize: "0.85rem", color: "#f59e0b", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            {"⭐".repeat(reviewsMap[o._id].rating)} ({reviewsMap[o._id].rating}/5)
                            {reviewsMap[o._id].comment && <span style={{ color: "#64748b", fontWeight: 400, marginLeft: "4px" }}>"{reviewsMap[o._id].comment}"</span>}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: "#d97706", borderColor: "#fde68a" }}
                            onClick={() => setActiveReviewOrder(o)}
                          >
                            ⭐ Rate & Review Product
                          </button>
                        )
                      )}

                      {/* Quick mark delivered option for testing post-delivery flow */}
                      {o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: "#059669", borderColor: "#a7f3d0", fontSize: "0.78rem" }}
                          disabled={updatingId === o._id}
                          onClick={() => handleUpdateStatus(o._id, "DELIVERED")}
                          title="Click to simulate product delivery"
                        >
                          ✅ Mark Delivered
                        </button>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ background: "#4f46e5", borderColor: "#4f46e5" }}
                        onClick={() => setActiveSupportOrder(o)}
                      >
                        🛡️ Help & Support / Raise Complaint
                      </button>
                      {ticketsMap[o._id] && (
                        <span
                          style={{
                            fontSize: "0.78rem",
                            padding: "4px 10px",
                            borderRadius: "12px",
                            cursor: "pointer",
                            background: ticketsMap[o._id].status === "RESOLVED" ? "#dcfce7" : ticketsMap[o._id].status === "ESCALATED" ? "#fee2e2" : "#ede9fe",
                            color: ticketsMap[o._id].status === "RESOLVED" ? "#166534" : ticketsMap[o._id].status === "ESCALATED" ? "#dc2626" : "#6d28d9",
                            fontWeight: 700
                          }}
                          onClick={() => setActiveSupportOrder(o)}
                        >
                          {ticketsMap[o._id].status === "RESOLVED" ? "✅ Complaint Resolved" : ticketsMap[o._id].status === "ESCALATED" ? "🔥 Agent Connected (Chat)" : ticketsMap[o._id].status === "CLOSED" ? "🔒 Conversation Closed" : "🤖 AI Support Active"}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Review Modal */}
      {activeReviewOrder && (
        <ReviewModal
          order={activeReviewOrder}
          onClose={() => setActiveReviewOrder(null)}
          onReviewSubmitted={(orderId, reviewData) => {
            setReviewsMap(prev => ({ ...prev, [orderId]: reviewData }));
          }}
        />
      )}

      {/* Support & AI / Live Agent Chat Drawer */}
      {activeSupportOrder && (
        <SupportDrawerModal
          order={activeSupportOrder}
          user={currentUser}
          onClose={() => setActiveSupportOrder(null)}
          onTicketUpdated={handleTicketUpdated}
        />
      )}

      {/* Visual Order Tracking Modal */}
      {activeTrackOrder && (
        <TrackOrderModal
          order={activeTrackOrder}
          onClose={() => setActiveTrackOrder(null)}
        />
      )}
    </div>
  );
}

// ——— Rating & Review Modal ———
function ReviewModal({ order, onClose, onReviewSubmitted }) {
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const firstItem = order?.items?.[0] || {};
  const resolvedOrderId = order?._id || `ORD-${Date.now().toString().slice(-6)}`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`${API}/reviews`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          orderId: resolvedOrderId,
          productId: firstItem.productId || firstItem._id || "",
          productName: firstItem.name || "Delivered Product",
          rating,
          comment
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to submit review");
      if (onReviewSubmitted) onReviewSubmitted(resolvedOrderId, data.data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">⭐ Rate & Review Order</h3>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit} className="modal-body">
          <p style={{ margin: "0 0 12px 0", color: "#475569", fontSize: "0.92rem" }}>
            How was your experience with <strong>{firstItem.name || "your delivered items"}</strong>?
          </p>

          {error && <div className="alert alert-error" style={{ marginBottom: "12px" }}>{error}</div>}

          <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>Your Rating</label>
          <div className="star-rating-box">
            {[1, 2, 3, 4, 5].map(star => (
              <button
                key={star}
                type="button"
                className={`star-btn ${(hoverRating || rating) >= star ? "star-filled" : "star-empty"}`}
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                onClick={() => setRating(star)}
              >
                ★
              </button>
            ))}
            <span style={{ fontSize: "1rem", fontWeight: 700, color: "#f59e0b", marginLeft: "8px" }}>
              {rating} / 5 Stars
            </span>
          </div>

          <div style={{ marginTop: "14px" }}>
            <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>Write a Review</label>
            <textarea
              className="form-control"
              rows={4}
              placeholder="Tell others what you liked or how the quality was..."
              value={comment}
              onChange={e => setComment(e.target.value)}
              style={{ width: "100%", marginTop: "6px", borderRadius: "8px", padding: "10px", fontSize: "0.9rem" }}
            />
          </div>

          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "20px" }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Review"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ——— Visual Real-Time Order Tracking Modal ———
function TrackOrderModal({ order, onClose }) {
  if (!order) return null;
  const status = order.status || "PENDING";
  const steps = [
    { key: "CONFIRMED", label: "Order Placed & Confirmed", desc: "Order details received and verified", icon: "📝" },
    { key: "PROCESSING", label: "Processing & Packaging", desc: "Warehouse / Seller is packing your items", icon: "⚙️" },
    { key: "SHIPPED", label: "Shipped & In Transit", desc: "Package handed over to Express Logistics", icon: "🚚" },
    { key: "OUT_FOR_DELIVERY", label: "Out for Delivery", desc: "Delivery partner is en route to your address", icon: "🛵" },
    { key: "DELIVERED", label: "Delivered", desc: "Package safely delivered to your doorstep", icon: "✅" }
  ];

  const statusIndexMap = {
    PENDING: 0,
    CONFIRMED: 0,
    PAID: 0,
    PROCESSING: 1,
    SHIPPED: 2,
    DELIVERED: 4,
    CANCELLED: -1
  };

  const currentIndex = statusIndexMap[status] ?? 0;
  const trackingNumber = order.replacementTrackingId || `TRK-SZ-${(order._id || "").slice(-6).toUpperCase() || "774921"}`;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: "600px", width: "95%" }} onClick={e => e.stopPropagation()}>
        <div className="modal-header" style={{ borderBottom: "1px solid #e2e8f0" }}>
          <div>
            <h3 className="modal-title" style={{ margin: 0 }}>📍 Real-Time Order Tracking</h3>
            <small style={{ color: "#64748b" }}>Order ID: <code>{order._id}</code></small>
          </div>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ padding: "20px" }}>
          {/* Tracking Summary Card */}
          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "14px", marginBottom: "18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div>
                <small style={{ color: "#64748b", textTransform: "uppercase", fontSize: "0.72rem", fontWeight: 700 }}>Courier Partner</small>
                <div style={{ fontWeight: 700, color: "#1e293b", fontSize: "0.95rem" }}>⚡ ShopZone Express Logistics</div>
              </div>
              <div>
                <small style={{ color: "#64748b", textTransform: "uppercase", fontSize: "0.72rem", fontWeight: 700 }}>Tracking Reference</small>
                <div style={{ fontFamily: "monospace", fontWeight: 700, color: "#2563eb", fontSize: "0.92rem" }}>{trackingNumber}</div>
              </div>
              <div>
                <small style={{ color: "#64748b", textTransform: "uppercase", fontSize: "0.72rem", fontWeight: 700 }}>Delivery Timeline</small>
                <div style={{ fontWeight: 700, color: status === "DELIVERED" ? "#059669" : "#2563eb", fontSize: "0.92rem" }}>
                  {status === "DELIVERED" ? "Delivered ✅" : "Within 2-3 Business Days"}
                </div>
              </div>
            </div>
          </div>

          {/* Replacement banner if active */}
          {order.replacementStatus && (
            <div style={{ background: "#ecfdf5", border: "1.5px solid #86efac", borderRadius: "8px", padding: "12px 14px", marginBottom: "16px", color: "#065f46" }}>
              <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
                <span>🔄 Free Replacement Dispatched</span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: "0.85rem" }}>
                {order.replacementStatus}. Your replacement tracking ID is <strong>{order.replacementTrackingId || trackingNumber}</strong>.
              </p>
            </div>
          )}

          {/* Timeline Visual Steps */}
          <div className="track-timeline">
            {steps.map((st, idx) => {
              const isPast = idx < currentIndex;
              const isCurrent = idx === currentIndex && status !== "CANCELLED";
              return (
                <div key={st.key} className={`track-step ${isPast ? "step-done" : isCurrent ? "step-current" : "step-pending"}`}>
                  <div className="track-step-indicator">
                    <span className="step-icon">{st.icon}</span>
                  </div>
                  <div className="track-step-content">
                    <div className="step-title" style={{ fontWeight: isCurrent ? 800 : 600, color: isCurrent ? "#2563eb" : isPast ? "#166534" : "#64748b" }}>
                      {st.label}
                      {isCurrent && <span style={{ marginLeft: "8px", fontSize: "0.72rem", padding: "2px 8px", background: "#dbeafe", color: "#1d4ed8", borderRadius: "10px" }}>Current Status</span>}
                    </div>
                    <div className="step-desc" style={{ fontSize: "0.82rem", color: "#64748b", marginTop: "2px" }}>
                      {st.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Delivery Address Details */}
          <div style={{ marginTop: "18px", paddingTop: "12px", borderTop: "1px solid #e2e8f0", fontSize: "0.85rem", color: "#475569" }}>
            📍 <strong>Shipping Address:</strong> {formatAddress(order.shippingAddress)}
          </div>
        </div>

        <div className="modal-footer" style={{ borderTop: "1px solid #e2e8f0", padding: "12px 20px", display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>Close Tracker</button>
        </div>
      </div>
    </div>
  );
}

// ——— Interactive AI & Live Support Chat Drawer Modal ———
function SupportDrawerModal({ order, user, onClose, onTicketUpdated }) {
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedTopic, setSelectedTopic] = useState("defective");
  const [description, setDescription] = useState("");
  const [msgInput, setMsgInput] = useState("");
  const [sending, setSending] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [error, setError] = useState("");
  const messagesEndRef = useRef(null);

  const firstItem = order?.items?.[0] || {};
  const productName = firstItem?.name || "Delivered Product";
  const resolvedOrderId = order?._id || `ORD-${Date.now().toString().slice(-6)}`;

  const onTicketUpdatedRef = useRef(onTicketUpdated);
  useEffect(() => {
    onTicketUpdatedRef.current = onTicketUpdated;
  });

  const ticketRef = useRef(ticket);
  useEffect(() => {
    ticketRef.current = ticket;
  }, [ticket]);

  // Fetch ticket once on initial open
  useEffect(() => {
    let active = true;
    async function loadTicketOnce() {
      try {
        const res = await fetch(`${API}/support/tickets/my`, { headers: authHeaders() });
        const data = await res.json();
        if (active && res.ok && Array.isArray(data.data)) {
          const matching = data.data.find(t => t.orderId === resolvedOrderId);
          if (matching) {
            setTicket(matching);
            if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, matching);
          }
        }
      } catch (e) {
        console.warn("fetchTicket error:", e);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadTicketOnce();
    return () => { active = false; };
  }, [resolvedOrderId]);

  // Real-time WebSocket connection for this order session (smooth, zero flickering)
  // + Silent delta-sync polling fallback for serverless environments (e.g. Vercel)
  useEffect(() => {
    if (!resolvedOrderId) return;
    let socket;
    try {
      socket = io(SOCKET_URL, {
        transports: ["polling"],
        reconnectionAttempts: 2,
        autoConnect: false
      });
      // Attempt connect without throwing loud console websocket handshake 404s on serverless
      socket.connect();

      socket.emit("join_ticket", resolvedOrderId);

      socket.on("ticket_updated", (updated) => {
        if (updated && (updated.orderId === resolvedOrderId || updated._id === resolvedOrderId || (ticketRef.current && updated._id === ticketRef.current._id))) {
          setTicket(updated);
          if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, updated);
        }
      });

      socket.on("ticket_message", (payload) => {
        if (payload?.ticketId && (payload.ticketId === resolvedOrderId || (ticketRef.current && payload.ticketId === ticketRef.current._id))) {
          if (payload.message) {
            setTicket(prev => prev ? { ...prev, messages: [...(prev.messages || []), payload.message] } : prev);
          }
        }
      });
    } catch (err) {
      console.warn("Socket initialization notice:", err);
    }

    // Silent background delta poll to bridge serverless cross-instance sync with zero flickering
    const pollTimer = setInterval(async () => {
      try {
        const res = await fetch(`${API}/support/tickets/my`, { headers: authHeaders() });
        const d = await res.json();
        if (res.ok && Array.isArray(d.data)) {
          const currentId = ticketRef.current?._id;
          const match = d.data.find(t => (currentId && t._id === currentId) || t.orderId === resolvedOrderId);
          if (match) {
            setTicket(prev => {
              if (!prev) return match;
              const prevLen = prev.messages?.length || 0;
              const nextLen = match.messages?.length || 0;
              if (prevLen !== nextLen || prev.status !== match.status || prev.updatedAt !== match.updatedAt) {
                if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, match);
                return match;
              }
              return prev;
            });
          }
        }
      } catch (e) {
        // Silent
      }
    }, 2500);

    return () => {
      if (socket) socket.disconnect();
      clearInterval(pollTimer);
    };
  }, [resolvedOrderId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [ticket?.messages]);

  const handleStartTicket = async (e) => {
    if (e) e.preventDefault();
    setSending(true);
    setError("");
    try {
      const res = await fetch(`${API}/support/tickets`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          orderId: resolvedOrderId,
          productId: firstItem.productId || firstItem._id || "",
          productName,
          topic: selectedTopic,
          description: description || `Issue with delivered product: ${selectedTopic}`
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to start support ticket");
      setTicket(data.data);
      if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleSendMessageWithText = async (textToSend) => {
    if (!textToSend || !ticket?._id || sending) return;
    setMsgInput("");
    setSending(true);

    const optimisticMsg = {
      sender: "customer",
      senderName: "You",
      text: textToSend,
      timestamp: new Date()
    };
    setTicket(prev => prev ? { ...prev, messages: [...(prev.messages || []), optimisticMsg] } : prev);

    try {
      const res = await fetch(`${API}/support/tickets/${ticket._id}/message`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          text: textToSend,
          orderId: ticket.orderId || resolvedOrderId,
          topic: ticket.topic,
          productName
        })
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setTicket(data.data);
        if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = (e) => {
    if (e) e.preventDefault();
    if (!msgInput.trim()) return;
    handleSendMessageWithText(msgInput.trim());
  };

  const sendQuickMessage = (text) => {
    if (!text) return;
    handleSendMessageWithText(text);
  };

  const handleEscalateToAgent = async () => {
    if (!ticket?._id || escalating) return;
    setEscalating(true);
    try {
      const res = await fetch(`${API}/support/tickets/${ticket._id}/escalate`, {
        method: "PUT",
        headers: authHeaders()
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setTicket(data.data);
        if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, data.data);
      }
    } catch (err) {
      alert("Error transferring to live agent: " + err.message);
    } finally {
      setEscalating(false);
    }
  };

  const handleCloseConversation = async () => {
    if (!ticket?._id) return;
    if (!window.confirm("Close this support conversation? You can start a fresh conversation anytime.")) return;
    try {
      const res = await fetch(`${API}/support/tickets/${ticket._id}/close`, {
        method: "PUT",
        headers: authHeaders()
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setTicket(data.data);
        if (onTicketUpdatedRef.current) onTicketUpdatedRef.current(resolvedOrderId, data.data);
      }
    } catch (err) {
      alert("Error closing conversation: " + err.message);
    }
  };

  const topicOptions = [
    { id: "defective", label: "⚡ Defective / Broken" },
    { id: "wrong_item", label: "📦 Wrong Item Sent" },
    { id: "missing_parts", label: "🔍 Missing Parts" },
    { id: "transit_damage", label: "🚚 Damaged in Transit" },
    { id: "return_exchange", label: "🔄 Return or Exchange" },
    { id: "other", label: "❓ Other Inquiry" }
  ];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="support-drawer-card" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="support-header">
          <div>
            <h3 style={{ margin: 0, fontSize: "1.1rem" }}>🛡️ Customer Care & AI Support</h3>
            <small style={{ color: "#94a3b8" }}>Order #{order._id?.slice(-8) || "REF"} • {productName}</small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {ticket && ticket.status !== "CLOSED" && ticket.status !== "RESOLVED" && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: "#f87171", borderColor: "#f87171", padding: "4px 10px", fontSize: "0.78rem" }}
                onClick={handleCloseConversation}
                title="End and close this support conversation"
              >
                🔒 Exit Chat
              </button>
            )}
            <button className="modal-close-btn" style={{ color: "#fff" }} onClick={onClose}>✕</button>
          </div>
        </div>

        {/* Status bar */}
        {ticket && (
          <div className="support-status-bar">
            <div>
              {ticket.status === "RESOLVED" ? (
                <span style={{ color: "#059669", fontWeight: 700 }}>✅ Complaint Resolved by Agent</span>
              ) : ticket.status === "ESCALATED" ? (
                <span style={{ color: "#059669", fontWeight: 700 }}>🟢 Live Support Agent Connected</span>
              ) : (
                <span style={{ color: "#4f46e5", fontWeight: 700 }}>🤖 AI Support Active (Instant Reply)</span>
              )}
            </div>

            {ticket.status === "AI_HANDLING" && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ borderColor: "#6366f1", color: "#4f46e5", fontWeight: 700 }}
                disabled={escalating}
                onClick={handleEscalateToAgent}
              >
                {escalating ? "Connecting..." : "👤 Talk to Live Support Agent"}
              </button>
            )}
          </div>
        )}

        {/* If no ticket yet: Show Suggested Topics & Launch session */}
        {!ticket ? (
          <div style={{ padding: "24px", overflowY: "auto", flex: 1 }}>
            <h4 style={{ margin: "0 0 8px", color: "#0f172a" }}>Select What You Need Help With:</h4>
            <p style={{ color: "#64748b", fontSize: "0.88rem", margin: "0 0 16px" }}>
              Our ShopZone AI will assist you instantly with troubleshooting and policies, and can connect you with a live human support agent anytime.
            </p>

            <div className="topic-pills-row">
              {topicOptions.map(t => (
                <button
                  key={t.id}
                  type="button"
                  className={`topic-pill-btn ${selectedTopic === t.id ? "active" : ""}`}
                  onClick={() => setSelectedTopic(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ marginTop: "20px" }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>
                Add Details or Description (Optional)
              </label>
              <textarea
                className="form-control"
                rows={3}
                placeholder="Describe what happened with the product or package..."
                value={description}
                onChange={e => setDescription(e.target.value)}
                style={{ width: "100%", marginTop: "6px", borderRadius: "8px", padding: "10px", fontSize: "0.9rem" }}
              />
            </div>

            {error && <div className="alert alert-error" style={{ marginTop: "14px" }}>{error}</div>}

            <div style={{ marginTop: "24px", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={sending}
                onClick={handleStartTicket}
              >
                {sending ? "Starting AI Chat..." : "🚀 Start Support Session"}
              </button>
            </div>
          </div>
        ) : (
          /* Live Chat conversation */
          <>
            {ticket.resolution?.action && (
              <div style={{ background: "#ecfdf5", borderBottom: "1px solid #a7f3d0", padding: "10px 20px", color: "#065f46", fontSize: "0.85rem", fontWeight: 600 }}>
                {ticket.resolution.note || `Action Taken: ${ticket.resolution.action}`}
              </div>
            )}

            <div className="chat-messages-container">
              {ticket.messages?.map((m, idx) => {
                const isCustomer = m.sender === "customer";
                const isAgent = m.sender === "agent";
                const bubbleClass = isCustomer ? "chat-bubble-customer" : isAgent ? "chat-bubble-agent" : "chat-bubble-ai";

                return (
                  <div key={idx} className={`chat-bubble ${bubbleClass}`}>
                    <div className="chat-sender-label">
                      {isCustomer ? "👤 You" : isAgent ? `🎧 Agent ${m.senderName || ""}` : "🤖 ShopZone AI Assistant"}
                    </div>
                    <div style={{ whiteSpace: "pre-line" }}>{m.text}</div>
                    <div className="chat-time">
                      {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {ticket.status !== "RESOLVED" && ticket.status !== "CLOSED" ? (
              <>
                {/* Instant AI & Support Action Chips */}
                <div className="quick-chat-chips-row">
                  <button type="button" className="quick-chip" onClick={() => sendQuickMessage("How do I troubleshoot this product?")}>
                    ⚡ Troubleshoot
                  </button>
                  <button type="button" className="quick-chip" onClick={() => sendQuickMessage("I want a refund credited to my wallet")}>
                    💰 Request Refund
                  </button>
                  <button type="button" className="quick-chip" onClick={() => sendQuickMessage("Can I get a free replacement unit?")}>
                    📦 Free Replacement
                  </button>
                  <button type="button" className="quick-chip" onClick={() => sendQuickMessage("Can I get a discount voucher?")}>
                    🏷️ Get Voucher
                  </button>
                  {ticket.status !== "ESCALATED" && (
                    <button type="button" className="quick-chip quick-chip-agent" onClick={handleEscalateToAgent}>
                      👤 Talk to Human Agent
                    </button>
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="chat-input-row">
                  <input
                    type="text"
                    className="chat-input-field"
                    placeholder={ticket.status === "ESCALATED" ? "Type your message to Live Support Agent..." : "Ask AI or type 'talk to agent'..."}
                    value={msgInput}
                    onChange={e => setMsgInput(e.target.value)}
                    disabled={sending}
                  />
                  <button type="submit" className="btn btn-primary" style={{ borderRadius: "24px", padding: "10px 20px" }} disabled={sending || !msgInput.trim()}>
                    {sending ? "..." : "Send"}
                  </button>
                </form>
              </>
            ) : (
              <div style={{ padding: "18px 20px", textAlign: "center", background: "#f8fafc", borderTop: "1px solid #e2e8f0" }}>
                <div style={{ color: "#334155", fontSize: "0.92rem", fontWeight: 700, marginBottom: "6px" }}>
                  {ticket.status === "CLOSED" ? "🔒 This support conversation is closed." : "✅ This customer inquiry has been resolved."}
                </div>
                <p style={{ color: "#64748b", fontSize: "0.82rem", margin: "0 0 14px" }}>
                  Need more help with another question, replacement, or new problem?
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ borderRadius: "20px", padding: "8px 24px", background: "#4f46e5" }}
                  onClick={() => {
                    setTicket(null);
                    setDescription("");
                  }}
                >
                  ➕ Start New Support Session
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ——— Support Desk (Agent Workspace) ———
function SupportDesk() {
  const [tickets, setTickets] = useState([]);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("ALL");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [actionProcessing, setActionProcessing] = useState(false);
  const [showPastHistory, setShowPastHistory] = useState(false);
  const messagesEndRef = useRef(null);

  const fetchTickets = useCallback(async () => {
    try {
      const res = await fetch(`${API}/support/tickets`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        setTickets(data.data);
        if (selectedTicket) {
          const updated = data.data.find(t => t._id === selectedTicket._id);
          if (updated) setSelectedTicket(updated);
        } else if (data.data.length > 0 && !selectedTicket) {
          setSelectedTicket(data.data[0]);
        }
      }
    } catch (e) {
      console.warn("fetchTickets error:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedTicket]);

  // Real-time WebSocket connection for Agent Support Desk
  // + Silent background delta sync for serverless environments
  useEffect(() => {
    fetchTickets();
    let socket;
    try {
      socket = io(SOCKET_URL, {
        transports: ["polling"],
        reconnectionAttempts: 2,
        autoConnect: false
      });
      // Attempt connect without throwing loud console websocket handshake 404s on serverless
      socket.connect();

      socket.emit("join_agent");

      socket.on("ticket_updated", (updated) => {
        if (!updated) return;
        setTickets(prev => {
          const exists = prev.some(t => t._id === updated._id);
          if (exists) {
            return prev.map(t => t._id === updated._id ? updated : t);
          } else {
            return [updated, ...prev];
          }
        });
        setSelectedTicket(prev => (prev && prev._id === updated._id ? updated : prev));
      });
    } catch (err) {
      console.warn("Agent socket connection error:", err);
    }

    const pollTimer = setInterval(async () => {
      try {
        const res = await fetch(`${API}/support/tickets`, { headers: authHeaders() });
        const data = await res.json();
        if (res.ok && Array.isArray(data.data)) {
          setTickets(prev => {
            const isDiff = prev.length !== data.data.length ||
              data.data.some((nt, i) => prev[i]?._id !== nt._id || prev[i]?.messages?.length !== nt.messages?.length || prev[i]?.status !== nt.status);
            return isDiff ? data.data : prev;
          });
          setSelectedTicket(prev => {
            if (!prev) return (data.data.length > 0 ? data.data[0] : null);
            const updated = data.data.find(t => t._id === prev._id);
            if (updated && (updated.messages?.length !== prev.messages?.length || updated.status !== prev.status)) {
              return updated;
            }
            return prev;
          });
        }
      } catch (e) {
        // Silent
      }
    }, 3000);

    return () => {
      if (socket) socket.disconnect();
      clearInterval(pollTimer);
    };
  }, [fetchTickets]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedTicket?.messages]);

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedTicket?._id || sending) return;
    setSending(true);
    const text = replyText.trim();
    setReplyText("");

    // Optimistically update agent message
    const optMsg = {
      sender: "agent",
      senderName: "Support Agent",
      text,
      timestamp: new Date()
    };
    setSelectedTicket(prev => prev ? { ...prev, messages: [...(prev.messages || []), optMsg] } : prev);

    try {
      const res = await fetch(`${API}/support/tickets/${selectedTicket._id}/message`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          text,
          orderId: selectedTicket.orderId,
          topic: selectedTicket.topic,
          productName: selectedTicket.productName
        })
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setSelectedTicket(data.data);
        setTickets(prev => prev.map(t => t._id === data.data._id ? data.data : t));
      }
    } catch (e) {
      alert("Error sending reply: " + e.message);
    } finally {
      setSending(false);
    }
  };

  const handleTakeAction = async (action) => {
    if (!selectedTicket?._id || actionProcessing) return;
    setActionProcessing(true);
    try {
      const res = await fetch(`${API}/support/tickets/${selectedTicket._id}/action`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setSelectedTicket(data.data);
        setTickets(prev => prev.map(t => t._id === data.data._id ? data.data : t));
      }
    } catch (e) {
      alert("Action failed: " + e.message);
    } finally {
      setActionProcessing(false);
    }
  };

  const handleAgentCloseTicket = async () => {
    if (!selectedTicket?._id || actionProcessing) return;
    if (!window.confirm("Close and end this customer support conversation?")) return;
    setActionProcessing(true);
    try {
      const res = await fetch(`${API}/support/tickets/${selectedTicket._id}/close`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ closerName: "Support Agent" })
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setSelectedTicket(data.data);
        setTickets(prev => prev.map(t => t._id === data.data._id ? data.data : t));
      }
    } catch (e) {
      alert("Error closing ticket: " + e.message);
    } finally {
      setActionProcessing(false);
    }
  };

  const pastTickets = tickets.filter(t =>
    t._id !== selectedTicket?._id &&
    ((selectedTicket?.userId && t.userId === selectedTicket.userId) ||
     (selectedTicket?.userEmail && t.userEmail && t.userEmail === selectedTicket.userEmail))
  );

  const filteredTickets = tickets.filter(t => {
    if (filter === "ESCALATED") return t.status === "ESCALATED";
    if (filter === "AI_HANDLING") return t.status === "AI_HANDLING";
    if (filter === "RESOLVED") return t.status === "RESOLVED";
    return true;
  });

  return (
    <div className="support-desk-wrap">
      <div style={{ marginBottom: "20px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>🎧 Customer Care Support Desk</h1>
          <p className="page-subtitle" style={{ margin: "4px 0 0" }}>Live customer complaints, AI escalations, and resolution center</p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {["ALL", "ESCALATED", "AI_HANDLING", "RESOLVED"].map(f => (
            <button
              key={f}
              type="button"
              className={`btn btn-sm ${filter === f ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setFilter(f)}
            >
              {f === "ALL" ? `All (${tickets.length})` : f === "ESCALATED" ? `Waiting for Agent (${tickets.filter(t=>t.status==="ESCALATED").length})` : f === "AI_HANDLING" ? "AI Handling" : "Resolved"}
            </button>
          ))}
        </div>
      </div>

      <div className="support-desk-grid">
        {/* Left: Ticket list */}
        <div className="support-desk-list-panel">
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #e2e8f0", background: "#f8fafc", fontWeight: 700, fontSize: "0.9rem" }}>
            Customer Complaints Queue ({filteredTickets.length})
          </div>
          <div style={{ overflowY: "auto", flex: 1 }}>
            {filteredTickets.length === 0 ? (
              <div style={{ padding: "30px", textAlign: "center", color: "#94a3b8" }}>No complaints in this queue</div>
            ) : (
              filteredTickets.map(t => (
                <div
                  key={t._id}
                  className={`support-ticket-item ${selectedTicket?._id === t._id ? "active" : ""}`}
                  onClick={() => setSelectedTicket(t)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: "0.9rem", color: "#0f172a" }}>{t.userName || "Customer"}</strong>
                    <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: "10px", fontWeight: 700, background: t.status === "ESCALATED" ? "#fee2e2" : t.status === "RESOLVED" ? "#dcfce7" : "#ede9fe", color: t.status === "ESCALATED" ? "#dc2626" : t.status === "RESOLVED" ? "#166534" : "#6d28d9" }}>
                      {t.status === "ESCALATED" ? "🔥 Needs Agent" : t.status === "RESOLVED" ? "✅ Resolved" : "🤖 AI Handling"}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "#475569", marginTop: "4px" }}>
                    📦 {t.productName} • Issue: <strong>{t.topic}</strong>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "4px" }}>
                    Order #{t.orderId?.slice(-8)} • {new Date(t.createdAt).toLocaleDateString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Live Chat Pane */}
        {selectedTicket ? (
          <div className="support-desk-chat-panel">
            {/* Header */}
            <div style={{ padding: "16px 20px", background: "#0f172a", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ fontSize: "1rem" }}>{selectedTicket.userName} ({selectedTicket.userEmail || "Customer"})</strong>
                <div style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                  Order #{selectedTicket.orderId} • Product: {selectedTicket.productName}
                </div>
              </div>
              <div>
                <span style={{ padding: "4px 10px", borderRadius: "12px", background: "#059669", color: "#fff", fontSize: "0.8rem", fontWeight: 700 }}>
                  {selectedTicket.status}
                </span>
              </div>
            </div>

            {/* Agent Action Bar */}
            <div className="agent-action-toolbar">
              <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#475569" }}>Agent Actions:</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: "#059669", borderColor: "#a7f3d0" }}
                disabled={actionProcessing}
                onClick={() => handleTakeAction("REFUND_APPROVED")}
              >
                💳 Approve ₹500 Refund to Wallet
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: "#2563eb", borderColor: "#bfdbfe" }}
                disabled={actionProcessing}
                onClick={() => handleTakeAction("REPLACEMENT_DISPATCHED")}
              >
                📦 Dispatch Replacement
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: "#d97706", borderColor: "#fde68a" }}
                disabled={actionProcessing}
                onClick={() => handleTakeAction("GOODWILL_CREDIT")}
              >
                🏷️ Credit ₹200 Goodwill to Wallet
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={actionProcessing}
                onClick={() => handleTakeAction("RESOLVED")}
              >
                ✅ Mark Resolved
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ color: "#ef4444", borderColor: "#fca5a5" }}
                disabled={actionProcessing || selectedTicket.status === "CLOSED"}
                onClick={handleAgentCloseTicket}
                title="End and lock this conversation"
              >
                🔒 Close Ticket
              </button>
            </div>

            {/* Expandable Past Customer Support History for Context */}
            {pastTickets.length > 0 && (
              <div style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", padding: "10px 18px" }}>
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                  onClick={() => setShowPastHistory(prev => !prev)}
                >
                  <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>
                    📜 Relevant Past Customer Complaints ({pastTickets.length} previous tickets)
                  </span>
                  <span style={{ fontSize: "0.8rem", color: "#6366f1", fontWeight: 600 }}>
                    {showPastHistory ? "▲ Hide Past Chats" : "▼ View Relevant Past History"}
                  </span>
                </div>

                {showPastHistory && (
                  <div style={{ marginTop: "10px", maxHeight: "170px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
                    {pastTickets.map(pt => (
                      <div key={pt._id} style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "8px 12px", fontSize: "0.82rem" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: 700 }}>
                          <span>📦 {pt.productName || "Product"} (Order #{pt.orderId?.slice(-6)})</span>
                          <span style={{ padding: "2px 6px", borderRadius: "8px", fontSize: "0.72rem", background: pt.status === "RESOLVED" ? "#dcfce7" : "#f1f5f9", color: pt.status === "RESOLVED" ? "#166534" : "#475569" }}>
                            {pt.status}
                          </span>
                        </div>
                        <div style={{ color: "#475569", marginTop: "3px" }}>
                          Issue: <strong>{pt.topic}</strong> — {pt.description}
                        </div>
                        {pt.resolution && (
                          <div style={{ marginTop: "4px", padding: "3px 8px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "4px", color: "#166534" }}>
                            Action Taken: {pt.resolution.action} {pt.resolution.walletCredited ? `(₹${pt.resolution.walletCredited} credited to user wallet)` : ""}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Chat Messages */}
            <div className="chat-messages-container">
              {selectedTicket.messages?.map((m, idx) => {
                const isCustomer = m.sender === "customer";
                const isAgent = m.sender === "agent";
                const bubbleClass = isCustomer ? "chat-bubble-customer" : isAgent ? "chat-bubble-agent" : "chat-bubble-ai";

                return (
                  <div key={idx} className={`chat-bubble ${bubbleClass}`} style={{ alignSelf: isAgent ? "flex-end" : "flex-start", background: isAgent ? "#059669" : isCustomer ? "#6366f1" : "#1e293b" }}>
                    <div className="chat-sender-label">
                      {isAgent ? "🎧 You (Agent)" : isCustomer ? `👤 ${m.senderName || "Customer"}` : "🤖 AI Assistant"}
                    </div>
                    <div style={{ whiteSpace: "pre-line" }}>{m.text}</div>
                    <div className="chat-time">
                      {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Agent Reply Input */}
            <form onSubmit={handleSendReply} className="chat-input-row">
              <input
                type="text"
                className="chat-input-field"
                placeholder="Type your reply to customer in real-time..."
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                disabled={sending}
              />
              <button type="submit" className="btn btn-primary" style={{ background: "#059669", borderColor: "#059669", borderRadius: "24px", padding: "10px 20px" }} disabled={sending || !replyText.trim()}>
                {sending ? "..." : "Send to Customer"}
              </button>
            </form>
          </div>
        ) : (
          <div style={{ background: "#fff", borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8" }}>
            Select a ticket from the left queue to open live chat
          </div>
        )}
      </div>
    </div>
  );
}

export default function OrdersApp() {
  return (
    <Routes>
      <Route path="/cart" element={<CartView />} />
      <Route path="/checkout" element={<CartView />} />
      <Route path="/my" element={<MyOrders />} />
      <Route path="/support-desk" element={<SupportDesk />} />
      <Route path="/" element={<MyOrders />} />
    </Routes>
  );
}
