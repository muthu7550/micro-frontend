import React, { useState, useEffect, useRef } from "react";

const API = (typeof process !== "undefined" && process.env.REACT_APP_API_URL) || "https://microservices-mu.vercel.app/api";

function authHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: "Bearer " + localStorage.getItem("token")
  };
}

const PRIZES = [
  { id: 0, label: "₹25 Cash", type: "CASH", amount: 25, color: "#4f46e5" },
  { id: 1, label: "10% OFF", type: "VOUCHER", amount: 50, code: "SPIN10", color: "#059669" },
  { id: 2, label: "₹50 Cash", type: "CASH", amount: 50, color: "#d97706" },
  { id: 3, label: "Free Delivery", type: "VOUCHER", amount: 40, code: "FREESHIP", color: "#2563eb" },
  { id: 4, label: "₹100 Cash", type: "CASH", amount: 100, color: "#dc2626" },
  { id: 5, label: "₹10 Cash", type: "CASH", amount: 10, color: "#7c3aed" },
  { id: 6, label: "₹150 Voucher", type: "VOUCHER", amount: 150, code: "LUCKY150", color: "#0891b2" },
  { id: 7, label: "₹20 Cash", type: "CASH", amount: 20, color: "#16a34a" }
];

export default function DailySpinModal({ onClose, user }) {
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [winningPrize, setWinningPrize] = useState(null);
  const [spinsLeft, setSpinsLeft] = useState(2);
  const [message, setMessage] = useState("");

  const uid = user?._id || user?.id || "guest";
  const todayStr = new Date().toISOString().slice(0, 10);
  const spinStorageKey = `sz_spins_${uid}_${todayStr}`;

  useEffect(() => {
    try {
      const stored = localStorage.getItem(spinStorageKey);
      if (stored !== null) {
        const count = Number(stored) || 0;
        setSpinsLeft(Math.max(0, 2 - count));
      } else {
        setSpinsLeft(2);
      }
    } catch {}
  }, [spinStorageKey]);

  const handleSpin = async () => {
    if (spinning || spinsLeft <= 0) return;

    setSpinning(true);
    setWinningPrize(null);
    setMessage("");

    // Randomize winner index
    const prizeIndex = Math.floor(Math.random() * PRIZES.length);
    const selected = PRIZES[prizeIndex];

    // Compute rotation degrees
    const sliceAngle = 360 / PRIZES.length;
    const extraRounds = 5 + Math.floor(Math.random() * 3); // 5 to 7 full circles
    // Align slice at the top pointer (90 deg offset)
    const targetDeg = rotation + (extraRounds * 360) + (360 - (prizeIndex * sliceAngle) - (sliceAngle / 2));

    setRotation(targetDeg);

    setTimeout(async () => {
      setSpinning(false);
      setWinningPrize(selected);

      // Decrement spin count
      const currentStored = Number(localStorage.getItem(spinStorageKey) || 0) + 1;
      localStorage.setItem(spinStorageKey, String(currentStored));
      setSpinsLeft(Math.max(0, 2 - currentStored));

      // Post win to server API to credit wallet or add voucher
      try {
        const res = await fetch(`${API}/users/wallet/spin-win`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            prizeType: selected.type,
            amount: selected.amount,
            voucherCode: selected.code || "",
            title: `Won in Daily Spin: ${selected.label}`
          })
        });
        const data = await res.json();
        if (res.ok && data?.walletBalance !== undefined) {
          window.dispatchEvent(new CustomEvent("wallet-change"));
          setMessage(data.message || `🎉 ${selected.label} credited to your account!`);
        } else {
          setMessage(`🎉 You won ${selected.label}! Added to your profile.`);
          window.dispatchEvent(new CustomEvent("wallet-change"));
        }
      } catch (e) {
        setMessage(`🎉 You won ${selected.label}! Enjoy your reward.`);
        window.dispatchEvent(new CustomEvent("wallet-change"));
      }
    }, 4500); // 4.5s spin duration
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 100000 }}>
      <div
        className="modal-card"
        style={{
          maxWidth: "500px",
          width: "95%",
          textAlign: "center",
          borderRadius: "20px",
          overflow: "hidden",
          background: "linear-gradient(180deg, #1e1b4b 0%, #0f172a 100%)",
          color: "#fff",
          border: "2px solid #6366f1",
          boxShadow: "0 25px 60px rgba(99, 102, 241, 0.4)"
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: "18px 20px 10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ textAlign: "left" }}>
            <h3 style={{ margin: 0, fontSize: "1.25rem", color: "#fbbf24", display: "flex", alignItems: "center", gap: "6px" }}>
              <span>🎰</span> Daily Spin & Win!
            </h3>
            <small style={{ color: "#cbd5e1" }}>Spin 2 times daily for instant wallet cash & offer vouchers!</small>
          </div>
          <button className="modal-close-btn" style={{ color: "#fff", fontSize: "1.3rem" }} onClick={onClose}>✕</button>
        </div>

        {/* Spins Left Badge */}
        <div style={{ margin: "6px 0 16px" }}>
          <span
            style={{
              padding: "6px 16px",
              borderRadius: "20px",
              background: spinsLeft > 0 ? "rgba(99, 102, 241, 0.3)" : "rgba(239, 68, 68, 0.2)",
              border: `1.5px solid ${spinsLeft > 0 ? "#818cf8" : "#f87171"}`,
              color: spinsLeft > 0 ? "#e0e7ff" : "#fca5a5",
              fontSize: "0.85rem",
              fontWeight: 700
            }}
          >
            {spinsLeft > 0 ? `🎯 Spins Remaining Today: ${spinsLeft}/2` : "⏳ All 2 Daily Spins Used! Check back tomorrow"}
          </span>
        </div>

        {/* Wheel Container */}
        <div style={{ position: "relative", width: "280px", height: "280px", margin: "0 auto 20px" }}>
          {/* Top Pointer Needle */}
          <div
            style={{
              position: "absolute",
              top: "-12px",
              left: "50%",
              transform: "translateX(-50%)",
              width: "0",
              height: "0",
              borderLeft: "12px solid transparent",
              borderRight: "12px solid transparent",
              borderTop: "24px solid #fbbf24",
              zIndex: 10,
              filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.5))"
            }}
          />

          {/* Rotating Wheel */}
          <div
            style={{
              width: "100%",
              height: "100%",
              borderRadius: "50%",
              border: "6px solid #fbbf24",
              boxShadow: "0 0 25px rgba(251, 191, 36, 0.5)",
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? "transform 4.5s cubic-bezier(0.15, 0.9, 0.2, 1)" : "none",
              position: "relative",
              overflow: "hidden",
              background: "#1e1b4b"
            }}
          >
            {/* 8 SVG Wedges */}
            <svg viewBox="0 0 100 100" style={{ width: "100%", height: "100%", display: "block" }}>
              {PRIZES.map((p, i) => {
                const angle = 360 / PRIZES.length;
                const startAngle = (i * angle - 90) * (Math.PI / 180);
                const endAngle = ((i + 1) * angle - 90) * (Math.PI / 180);
                const x1 = 50 + 50 * Math.cos(startAngle);
                const y1 = 50 + 50 * Math.sin(startAngle);
                const x2 = 50 + 50 * Math.cos(endAngle);
                const y2 = 50 + 50 * Math.sin(endAngle);
                const pathData = `M 50 50 L ${x1} ${y1} A 50 50 0 0 1 ${x2} ${y2} Z`;

                const textAngle = i * angle + angle / 2;
                const rad = textAngle * (Math.PI / 180);
                const textX = 50 + 32 * Math.sin(rad);
                const textY = 50 - 32 * Math.cos(rad);

                return (
                  <g key={p.id}>
                    <path d={pathData} fill={p.color} stroke="#1e1b4b" strokeWidth="1" />
                    <text
                      x={textX}
                      y={textY}
                      fill="#ffffff"
                      fontSize="4.8"
                      fontWeight="bold"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${textAngle}, ${textX}, ${textY})`}
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Center Cap */}
            <div
              style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                background: "#fbbf24",
                border: "4px solid #fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.2rem",
                color: "#1e1b4b",
                fontWeight: 800,
                boxShadow: "0 2px 10px rgba(0,0,0,0.5)"
              }}
            >
              ★
            </div>
          </div>
        </div>

        {/* Winner Announcement */}
        {winningPrize && (
          <div
            style={{
              margin: "0 20px 16px",
              padding: "12px 16px",
              background: "linear-gradient(135deg, #059669 0%, #10b981 100%)",
              borderRadius: "12px",
              color: "#fff",
              fontWeight: 700,
              animation: "modalPop 0.3s ease"
            }}
          >
            <div style={{ fontSize: "1.1rem" }}>🎉 CONGRATULATIONS!</div>
            <div style={{ fontSize: "1.25rem", margin: "4px 0", color: "#fef08a" }}>{winningPrize.label}</div>
            <div style={{ fontSize: "0.82rem", opacity: 0.95 }}>{message}</div>
          </div>
        )}

        {/* Spin CTA Button */}
        <div style={{ padding: "0 24px 20px" }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{
              width: "100%",
              padding: "14px",
              fontSize: "1.1rem",
              fontWeight: 800,
              borderRadius: "30px",
              background: spinsLeft > 0 ? "linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)" : "#475569",
              borderColor: spinsLeft > 0 ? "#f59e0b" : "#475569",
              color: spinsLeft > 0 ? "#0f172a" : "#cbd5e1",
              boxShadow: spinsLeft > 0 ? "0 8px 25px rgba(245, 158, 11, 0.4)" : "none",
              cursor: spinsLeft > 0 && !spinning ? "pointer" : "not-allowed"
            }}
            disabled={spinning || spinsLeft <= 0}
            onClick={handleSpin}
          >
            {spinning ? "Spinning the Wheel..." : spinsLeft > 0 ? `🎲 SPIN NOW (${spinsLeft} Left)` : "Check Back Tomorrow"}
          </button>
        </div>
      </div>
    </div>
  );
}
