"use client";

import { useState } from "react";

export function CheckoutButton() {
  const [loading, setLoading] = useState(false);

  async function startCheckout() {
    setLoading(true);
    const res = await fetch("/api/stripe/checkout", { method: "POST" });
    const { url, error } = await res.json();
    if (error) {
      setLoading(false);
      alert(error);
      return;
    }
    window.location.href = url;
  }

  return (
    <button
      onClick={startCheckout}
      disabled={loading}
      className="mt-4 rounded-sm bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
    >
      {loading ? "Redirecting…" : "Upgrade to Pro"}
    </button>
  );
}
