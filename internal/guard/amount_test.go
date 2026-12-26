package guard

import (
	"math"
	"testing"
)

func TestSpendCannotBeNegative(t *testing.T) {
	g := New()
	g.Register("s", 1)
	for _, v := range []float64{-1, math.NaN(), math.Inf(1), 1e12} {
		if _, err := g.RecordSpend("s", v, ""); err != ErrInvalidAmount {
			t.Errorf("%v accepted: %v", v, err)
		}
	}
	if b, _ := g.Status("s"); b.SpentUSD != 0 {
		t.Errorf("spent = %v", b.SpentUSD)
	}
}
