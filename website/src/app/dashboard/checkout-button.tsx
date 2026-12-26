"use client";

import { useState } from "react";
import { BUTTON } from "@/components/console/ui";

export function CheckoutButton({ amount }: { amount: number }) {
  const [loading, setLoading] = useState(false);

  async function startCheckout() {
    setLoading(true);
    const res = await fetch("/api/stripe/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount }),
    });
    const { url, error } = await res.json();
    if (error) {
      setLoading(false);
      alert(error);
      return;
    }
    window.location.href = url;
  }

  return (
    <button onClick={startCheckout} disabled={loading} className={BUTTON}>
      {loading ? "Redirecting…" : `Add $${amount}`}
    </button>
  );
}
