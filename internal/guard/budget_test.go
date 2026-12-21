package guard

import "testing"

func TestAllowBeforeAnySpend(t *testing.T) {
	g := New()
	g.Register("sb1", 1.00)
	if err := g.Allow("sb1"); err != nil {
		t.Fatalf("expected Allow to succeed with no spend yet, got %v", err)
	}
}

func TestTripsAtLimitAndBlocksSubsequentAllow(t *testing.T) {
	g := New()
	g.Register("sb1", 1.00)

	b, err := g.RecordSpend("sb1", 0.40, "call 1")
	if err != nil {
		t.Fatalf("RecordSpend: %v", err)
	}
	if b.Tripped {
		t.Fatalf("should not trip below the limit, spent=%.2f", b.SpentUSD)
	}
	if err := g.Allow("sb1"); err != nil {
		t.Fatalf("Allow should still succeed below limit: %v", err)
	}

	b, err = g.RecordSpend("sb1", 0.70, "call 2")
	if err != nil {
		t.Fatalf("RecordSpend: %v", err)
	}
	if !b.Tripped {
		t.Fatalf("expected tripped after spend %.2f >= limit 1.00", b.SpentUSD)
	}
	if err := g.Allow("sb1"); err != ErrBudgetExceeded {
		t.Fatalf("expected ErrBudgetExceeded after trip, got %v", err)
	}
}

func TestResetUntripsButKeepsSpendHistory(t *testing.T) {
	g := New()
	g.Register("sb1", 1.00)
	g.RecordSpend("sb1", 2.00, "over limit")

	if err := g.Allow("sb1"); err != ErrBudgetExceeded {
		t.Fatalf("expected tripped, got %v", err)
	}

	b, err := g.Reset("sb1")
	if err != nil {
		t.Fatalf("Reset: %v", err)
	}
	if b.Tripped {
		t.Fatalf("expected untripped after Reset")
	}
	if b.SpentUSD != 2.00 {
		t.Fatalf("Reset must not clear spend total, got %.2f", b.SpentUSD)
	}
	if err := g.Allow("sb1"); err != nil {
		t.Fatalf("Allow should succeed after Reset: %v", err)
	}

	ledger, err := g.Ledger("sb1")
	if err != nil {
		t.Fatalf("Ledger: %v", err)
	}
	if len(ledger) != 1 {
		t.Fatalf("expected 1 ledger entry preserved across reset, got %d", len(ledger))
	}
}

func TestZeroLimitNeverTrips(t *testing.T) {
	g := New()
	g.Register("sb1", 0) // no ceiling configured
	g.RecordSpend("sb1", 999999, "huge")
	if err := g.Allow("sb1"); err != nil {
		t.Fatalf("a zero limit must mean no enforcement, got %v", err)
	}
}

func TestUnregisteredSandboxIsNotFound(t *testing.T) {
	g := New()
	if err := g.Allow("ghost"); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound for unregistered sandbox, got %v", err)
	}
	if _, err := g.RecordSpend("ghost", 1, ""); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestForgetRemovesSandbox(t *testing.T) {
	g := New()
	g.Register("sb1", 1.00)
	g.Forget("sb1")
	if err := g.Allow("sb1"); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound after Forget, got %v", err)
	}
}
