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
      className="mt-4 rounded-md bg-[#2EE6A6] px-4 py-2 font-medium text-[#0D1512] hover:bg-[#67f0c0] disabled:opacity-60"
    >
      {loading ? "Redirecting…" : "Upgrade to Pro"}
    </button>
  );
}
