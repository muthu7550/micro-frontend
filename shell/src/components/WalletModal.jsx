import React, { useState, useEffect } from "react";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL) || "https://microservices-mu.vercel.app/api";

function authHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: "Bearer " + localStorage.getItem("token")
  };
}

export default function WalletModal({ onClose, onBalanceUpdated }) {
  const [tab, setTab] = useState("deposit"); // deposit | withdraw | history
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Deposit Form State
  const [depositAmount, setDepositAmount] = useState("500");
  const [depositSenderMethod, setDepositSenderMethod] = useState("upi"); // upi | bank
  const [senderUpiId, setSenderUpiId] = useState("");
  const [senderAccount, setSenderAccount] = useState("");
  const [senderIfsc, setSenderIfsc] = useState("");
  const [depProcessing, setDepProcessing] = useState(false);
  const [depSuccessMsg, setDepSuccessMsg] = useState("");
  const [depError, setDepError] = useState("");

  // Withdraw Form State
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("upi"); // upi | bank
  const [upiId, setUpiId] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [withProcessing, setWithProcessing] = useState(false);
  const [withSuccessMsg, setWithSuccessMsg] = useState("");
  const [withError, setWithError] = useState("");

  const fetchWalletDetails = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API}/users/wallet/balance`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data?.data) {
        setBalance(Number(data.data.walletBalance) || 0);
        if (Array.isArray(data.data.walletTransactions)) {
          setTransactions(data.data.walletTransactions);
        }
      }
    } catch (e) {
      console.warn("Wallet fetch error:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWalletDetails();
  }, []);

  const handleDeposit = async (e) => {
    if (e) e.preventDefault();
    const amt = Number(depositAmount);
    setDepError("");
    setDepSuccessMsg("");

    if (!amt || amt <= 0) {
      setDepError("Please enter a valid deposit amount.");
      return;
    }

    if (depositSenderMethod === "upi" && !senderUpiId.trim()) {
      setDepError("Please enter your UPI ID (e.g., yourname@oksbi).");
      return;
    }

    if (depositSenderMethod === "bank" && (!senderAccount.trim() || !senderIfsc.trim())) {
      setDepError("Please enter your Bank Account Number and IFSC Code.");
      return;
    }

    setDepProcessing(true);
    try {
      const senderInfo = depositSenderMethod === "upi"
        ? `Sender UPI: ${senderUpiId.trim()}`
        : `Sender Acc: ${senderAccount.trim()} (${senderIfsc.trim().toUpperCase()})`;

      const res = await fetch(`${API}/users/wallet/deposit`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          amount: amt,
          method: "Free UPI / Bank Deposit",
          beneficiaryUpi: "muthu3861406-5@oksbi",
          senderMethod: depositSenderMethod,
          senderUpiId: senderUpiId.trim(),
          senderAccount: senderAccount.trim(),
          senderIfsc: senderIfsc.trim().toUpperCase(),
          senderInfo,
          transactionRef: `UPI-${Date.now().toString().slice(-6)}`
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Deposit failed");

      setBalance(data.walletBalance);
      setDepSuccessMsg(`🎉 ₹${amt} deposited successfully to muthu3861406-5@oksbi! Credited to your ShopZone Wallet.`);
      window.dispatchEvent(new CustomEvent("wallet-change"));
      if (onBalanceUpdated) onBalanceUpdated(data.walletBalance);

      // Refresh transactions
      fetchWalletDetails();
    } catch (err) {
      setDepError(err.message || "Failed to process deposit");
    } finally {
      setDepProcessing(false);
    }
  };

  const handleWithdraw = async (e) => {
    if (e) e.preventDefault();
    const amt = Number(withdrawAmount);
    setWithError("");
    setWithSuccessMsg("");

    if (!amt || amt <= 0) {
      setWithError("Please enter a valid withdrawal amount.");
      return;
    }
    if (amt > balance) {
      setWithError(`Insufficient wallet balance. You have ₹${balance.toFixed(2)} available.`);
      return;
    }
    if (payoutMethod === "upi" && !upiId.trim()) {
      setWithError("Please enter your valid UPI ID (e.g., yourname@okaxis).");
      return;
    }
    if (payoutMethod === "bank" && (!bankAccount.trim() || !bankIfsc.trim())) {
      setWithError("Please enter your Bank Account Number and IFSC Code.");
      return;
    }

    setWithProcessing(true);
    try {
      const res = await fetch(`${API}/users/wallet/withdraw`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          amount: amt,
          payoutMethod,
          upiId: upiId.trim(),
          accountNo: bankAccount.trim(),
          ifsc: bankIfsc.trim().toUpperCase()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Withdrawal failed");

      setBalance(data.walletBalance);
      const dest = payoutMethod === "upi" ? upiId : `Bank (${bankAccount.slice(-4)})`;
      setWithSuccessMsg(`✅ ₹${amt} payout to ${dest} processed successfully! Funds transferred.`);
      setWithdrawAmount("");
      window.dispatchEvent(new CustomEvent("wallet-change"));
      if (onBalanceUpdated) onBalanceUpdated(data.walletBalance);

      fetchWalletDetails();
    } catch (err) {
      setWithError(err.message);
    } finally {
      setWithProcessing(false);
    }
  };

  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=upi://pay?pa=muthu3861406-5@oksbi%26pn=ShopZone%20Store%26am=${depositAmount || "100"}%26cu=INR`;

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 100000 }}>
      <div
        className="modal-card"
        style={{ maxWidth: "560px", width: "95%", borderRadius: "18px", overflow: "hidden" }}
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div style={{ background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)", color: "#fff", padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}>
              <span>💳</span> ShopZone Wallet & Passbook
            </h3>
            <small style={{ color: "#94a3b8" }}>Instant simulated deposit, payout & rewards passbook</small>
          </div>
          <button className="modal-close-btn" style={{ color: "#fff", fontSize: "1.4rem" }} onClick={onClose}>✕</button>
        </div>

        {/* Balance Showcase Bar */}
        <div style={{ background: "#ecfdf5", borderBottom: "1px solid #a7f3d0", padding: "16px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span style={{ fontSize: "0.8rem", color: "#065f46", textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Available Balance</span>
            <div style={{ fontSize: "1.75rem", fontWeight: 800, color: "#065f46" }}>
              ₹{balance.toFixed(2)}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ color: "#059669", borderColor: "#a7f3d0", background: "#fff" }}
            onClick={fetchWalletDetails}
            disabled={loading}
          >
            {loading ? "..." : "🔄 Refresh"}
          </button>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: "flex", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
          <button
            type="button"
            style={{
              flex: 1,
              padding: "12px",
              border: "none",
              background: tab === "deposit" ? "#fff" : "transparent",
              color: tab === "deposit" ? "#2563eb" : "#64748b",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
              borderBottom: tab === "deposit" ? "3px solid #2563eb" : "3px solid transparent"
            }}
            onClick={() => setTab("deposit")}
          >
            ➕ Deposit (Add Money)
          </button>
          <button
            type="button"
            style={{
              flex: 1,
              padding: "12px",
              border: "none",
              background: tab === "withdraw" ? "#fff" : "transparent",
              color: tab === "withdraw" ? "#2563eb" : "#64748b",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
              borderBottom: tab === "withdraw" ? "3px solid #2563eb" : "3px solid transparent"
            }}
            onClick={() => setTab("withdraw")}
          >
            💸 Withdraw Money
          </button>
          <button
            type="button"
            style={{
              flex: 1,
              padding: "12px",
              border: "none",
              background: tab === "history" ? "#fff" : "transparent",
              color: tab === "history" ? "#2563eb" : "#64748b",
              fontWeight: 700,
              fontSize: "0.9rem",
              cursor: "pointer",
              borderBottom: tab === "history" ? "3px solid #2563eb" : "3px solid transparent"
            }}
            onClick={() => setTab("history")}
          >
            📜 Passbook
          </button>
        </div>

        {/* Tab 1: Deposit */}
        {tab === "deposit" && (
          <div style={{ padding: "20px 24px", maxHeight: "60vh", overflowY: "auto" }}>
            {depSuccessMsg && (
              <div style={{ background: "#ecfdf5", border: "1.5px solid #86efac", color: "#065f46", padding: "12px 16px", borderRadius: "8px", marginBottom: "16px", fontWeight: 600 }}>
                {depSuccessMsg}
              </div>
            )}
            {depError && (
              <div style={{ background: "#fef2f2", border: "1.5px solid #fecaca", color: "#991b1b", padding: "12px 16px", borderRadius: "8px", marginBottom: "16px", fontWeight: 600 }}>
                ⚠️ {depError}
              </div>
            )}

            <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>
              Enter Amount to Deposit (₹)
            </label>
            <div style={{ display: "flex", gap: "10px", marginTop: "6px", marginBottom: "12px" }}>
              <input
                type="number"
                min="1"
                className="form-control"
                value={depositAmount}
                onChange={e => setDepositAmount(e.target.value)}
                placeholder="e.g. 500"
                style={{ flex: 1, fontSize: "1.1rem", fontWeight: 700, padding: "10px 14px", border: "1.5px solid #cbd5e1", borderRadius: "8px" }}
              />
            </div>

            {/* Quick Preset Buttons */}
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "18px" }}>
              {[100, 200, 500, 1000, 2000].map(amt => (
                <button
                  key={amt}
                  type="button"
                  style={{
                    padding: "6px 14px",
                    borderRadius: "18px",
                    border: depositAmount === String(amt) ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
                    background: depositAmount === String(amt) ? "#eff6ff" : "#fff",
                    color: depositAmount === String(amt) ? "#1d4ed8" : "#475569",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                    cursor: "pointer"
                  }}
                  onClick={() => setDepositAmount(String(amt))}
                >
                  +₹{amt}
                </button>
              ))}
            </div>

            {/* Beneficiary Platform UPI Info */}
            <div style={{ background: "#eff6ff", border: "1.5px solid #bfdbfe", borderRadius: "12px", padding: "14px 16px", marginBottom: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <span style={{ fontSize: "0.82rem", color: "#1e40af", fontWeight: 700 }}>Deposit Destination (ShopZone Account):</span>
                <span style={{ background: "#dbeafe", color: "#1d4ed8", fontSize: "0.72rem", padding: "2px 8px", borderRadius: "10px", fontWeight: 700 }}>Official SBI UPI</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#fff", padding: "8px 12px", borderRadius: "8px", border: "1px solid #dbeafe" }}>
                <code style={{ fontSize: "0.95rem", fontWeight: 800, color: "#1e3a8a" }}>muthu3861406-5@oksbi</code>
                <button
                  type="button"
                  style={{ background: "none", border: "none", color: "#2563eb", cursor: "pointer", fontWeight: 700, fontSize: "0.8rem" }}
                  onClick={() => {
                    navigator.clipboard.writeText("muthu3861406-5@oksbi");
                    alert("Copied UPI ID: muthu3861406-5@oksbi");
                  }}
                >
                  📋 Copy
                </button>
              </div>
            </div>

            {/* User Sender Details (UPI or Bank Account) */}
            <div style={{ marginBottom: "18px" }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155", display: "block", marginBottom: "8px" }}>
                Select Your Payment Source (Deposit From):
              </label>
              <div style={{ display: "flex", gap: "10px", marginBottom: "12px" }}>
                <button
                  type="button"
                  style={{
                    flex: 1,
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: depositSenderMethod === "upi" ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
                    background: depositSenderMethod === "upi" ? "#eff6ff" : "#fff",
                    color: depositSenderMethod === "upi" ? "#1d4ed8" : "#475569",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                    cursor: "pointer"
                  }}
                  onClick={() => setDepositSenderMethod("upi")}
                >
                  📱 My UPI ID
                </button>
                <button
                  type="button"
                  style={{
                    flex: 1,
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: depositSenderMethod === "bank" ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
                    background: depositSenderMethod === "bank" ? "#eff6ff" : "#fff",
                    color: depositSenderMethod === "bank" ? "#1d4ed8" : "#475569",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                    cursor: "pointer"
                  }}
                  onClick={() => setDepositSenderMethod("bank")}
                >
                  🏦 My Bank Account
                </button>
              </div>

              {depositSenderMethod === "upi" ? (
                <div>
                  <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "#64748b" }}>Enter Your Sender UPI ID</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. user@oksbi, yourname@okaxis, 9876543210@paytm"
                    value={senderUpiId}
                    onChange={e => setSenderUpiId(e.target.value)}
                    style={{ marginTop: "4px", padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                  />
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div>
                    <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "#64748b" }}>Bank Account Number</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. 100234567890"
                      value={senderAccount}
                      onChange={e => setSenderAccount(e.target.value)}
                      style={{ marginTop: "4px", padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "#64748b" }}>Bank IFSC Code</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. SBIN0001234"
                      value={senderIfsc}
                      onChange={e => setSenderIfsc(e.target.value.toUpperCase())}
                      style={{ marginTop: "4px", padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Free Instant UPI QR Scanner */}
            <div style={{ background: "#f8fafc", border: "1.5px dashed #cbd5e1", borderRadius: "12px", padding: "16px", textAlign: "center", marginBottom: "16px" }}>
              <div style={{ fontWeight: 700, color: "#1e293b", fontSize: "0.92rem", marginBottom: "4px" }}>
                📱 Instant QR Scan & Pay to muthu3861406-5@oksbi
              </div>
              <p style={{ color: "#64748b", fontSize: "0.78rem", margin: "0 0 12px" }}>
                Scan with GPay, PhonePe, Paytm, or BHIM to pay directly to official merchant VPA:
              </p>
              <div style={{ display: "inline-block", padding: "8px", background: "#fff", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <img
                  src={qrUrl}
                  alt="UPI QR to muthu3861406-5@oksbi"
                  style={{ width: "140px", height: "140px", display: "block" }}
                />
              </div>
              <div style={{ marginTop: "10px", fontSize: "0.82rem", color: "#334155" }}>
                Pay To: <code>muthu3861406-5@oksbi</code> • Amount: <strong>₹{depositAmount || "0"}</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%", background: "#10b981", borderColor: "#10b981", padding: "12px", fontSize: "0.95rem", fontWeight: 700, borderRadius: "10px" }}
              disabled={depProcessing || !depositAmount}
              onClick={handleDeposit}
            >
              {depProcessing ? "Processing Deposit..." : `⚡ Confirm & Credit Deposit (+₹${depositAmount || "0"})`}
            </button>
          </div>
        )}

        {/* Tab 2: Withdraw */}
        {tab === "withdraw" && (
          <div style={{ padding: "20px 24px", maxHeight: "60vh", overflowY: "auto" }}>
            {withSuccessMsg && (
              <div style={{ background: "#ecfdf5", border: "1.5px solid #86efac", color: "#065f46", padding: "12px 16px", borderRadius: "8px", marginBottom: "16px", fontWeight: 600 }}>
                {withSuccessMsg}
              </div>
            )}
            {withError && (
              <div style={{ background: "#fef2f2", border: "1.5px solid #fecaca", color: "#991b1b", padding: "12px 16px", borderRadius: "8px", marginBottom: "16px", fontWeight: 600 }}>
                ⚠️ {withError}
              </div>
            )}

            <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155" }}>
              Withdrawal Amount (Max: ₹{balance.toFixed(2)})
            </label>
            <div style={{ display: "flex", gap: "10px", marginTop: "6px", marginBottom: "14px" }}>
              <input
                type="number"
                min="1"
                max={balance}
                className="form-control"
                value={withdrawAmount}
                onChange={e => setWithdrawAmount(e.target.value)}
                placeholder="Enter amount to withdraw"
                style={{ flex: 1, fontSize: "1.1rem", fontWeight: 700, padding: "10px 14px", border: "1.5px solid #cbd5e1", borderRadius: "8px" }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setWithdrawAmount(String(Math.floor(balance)))}
                style={{ fontSize: "0.82rem", fontWeight: 700 }}
              >
                Max
              </button>
            </div>

            <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#334155", display: "block", marginBottom: "8px" }}>
              Select Payout Method:
            </label>
            <div style={{ display: "flex", gap: "10px", marginBottom: "14px" }}>
              <button
                type="button"
                style={{
                  flex: 1,
                  padding: "10px",
                  borderRadius: "8px",
                  border: payoutMethod === "upi" ? "2px solid #2563eb" : "1px solid #cbd5e1",
                  background: payoutMethod === "upi" ? "#eff6ff" : "#fff",
                  color: payoutMethod === "upi" ? "#1d4ed8" : "#475569",
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  cursor: "pointer"
                }}
                onClick={() => setPayoutMethod("upi")}
              >
                📱 UPI ID (Instant)
              </button>
              <button
                type="button"
                style={{
                  flex: 1,
                  padding: "10px",
                  borderRadius: "8px",
                  border: payoutMethod === "bank" ? "2px solid #2563eb" : "1px solid #cbd5e1",
                  background: payoutMethod === "bank" ? "#eff6ff" : "#fff",
                  color: payoutMethod === "bank" ? "#1d4ed8" : "#475569",
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  cursor: "pointer"
                }}
                onClick={() => setPayoutMethod("bank")}
              >
                🏦 Bank Account (IMPS)
              </button>
            </div>

            {payoutMethod === "upi" ? (
              <div style={{ marginBottom: "18px" }}>
                <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "#475569" }}>UPI ID / VPA</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. mobile@upi or name@okhdfcbank"
                  value={upiId}
                  onChange={e => setUpiId(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: "8px", marginTop: "4px" }}
                />
              </div>
            ) : (
              <div style={{ marginBottom: "18px", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "#475569" }}>Bank Account Number</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Enter 9-18 digit Account Number"
                    value={bankAccount}
                    onChange={e => setBankAccount(e.target.value)}
                    style={{ width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: "8px", marginTop: "4px" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "#475569" }}>Bank IFSC Code</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. SBIN0001234"
                    value={bankIfsc}
                    onChange={e => setBankIfsc(e.target.value.toUpperCase())}
                    style={{ width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: "8px", marginTop: "4px", textTransform: "uppercase" }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: "100%", background: "#2563eb", borderColor: "#2563eb", padding: "12px", fontSize: "0.95rem", fontWeight: 700, borderRadius: "10px" }}
              disabled={withProcessing || !withdrawAmount || Number(withdrawAmount) <= 0}
              onClick={handleWithdraw}
            >
              {withProcessing ? "Processing Payout..." : `💸 Process Withdrawal (-₹${withdrawAmount || "0"})`}
            </button>
          </div>
        )}

        {/* Tab 3: Passbook / Transaction History */}
        {tab === "history" && (
          <div style={{ padding: "20px 24px", maxHeight: "60vh", overflowY: "auto" }}>
            <h4 style={{ margin: "0 0 12px 0", color: "#1e293b", fontSize: "0.95rem" }}>Recent Wallet Activity:</h4>
            {transactions.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 20px", color: "#94a3b8" }}>
                No wallet transactions recorded yet. Deposits, refunds, and spin wins will appear here.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {transactions.map((tx, idx) => {
                  const isCredit = tx.type === "DEPOSIT" || tx.type === "REFUND" || tx.type === "GOODWILL" || tx.type === "SPIN_WIN";
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0",
                        background: "#fff",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center"
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: "#1e293b", fontSize: "0.88rem" }}>
                          {tx.description || tx.method || tx.type}
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginTop: "2px" }}>
                          {tx.createdAt ? new Date(tx.createdAt).toLocaleString() : "Recent"} • Ref: <code>{tx.referenceId || "TX-SZ"}</code>
                        </div>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: "1rem", color: isCredit ? "#059669" : "#dc2626" }}>
                        {isCredit ? `+₹${tx.amount}` : `-₹${tx.amount}`}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div style={{ background: "#f8fafc", borderTop: "1px solid #e2e8f0", padding: "12px 24px", display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
