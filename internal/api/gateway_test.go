package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/baseconsole/baseconsole/internal/gateway"
	"github.com/baseconsole/baseconsole/internal/guard"
	"github.com/baseconsole/baseconsole/internal/memory"
	"github.com/baseconsole/baseconsole/internal/sandbox"
	"github.com/baseconsole/baseconsole/internal/timetravel"
)

const providerKey = "sk-test-provider-key"

type upstream struct {
	mu        sync.Mutex
	last      map[string]any
	cancelled chan struct{}
}

func (u *upstream) body() map[string]any {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.last
}

// ServeHTTP plays an OpenAI-compatible provider. Each call costs 10 input and
// 5 output tokens.
func (u *upstream) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer "+providerKey {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	if r.URL.Path == "/v1/models" {
		fmt.Fprint(w, `{"data":[{"id":"small"},{"id":"org/big"}]}`)
		return
	}
	var body map[string]any
	_ = json.NewDecoder(r.Body).Decode(&body)
	u.mu.Lock()
	u.last = body
	u.mu.Unlock()
	switch body["model"] {
	case "boom":
		w.WriteHeader(http.StatusInternalServerError)
		fmt.Fprint(w, "failed with "+providerKey)
		return
	case "redirect":
		http.Redirect(w, r, "http://127.0.0.1:1/", http.StatusFound)
		return
	}
	const usage = `"usage":{"prompt_tokens":10,"completion_tokens":5}`
	if body["stream"] != true {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"choices":[{"message":{"content":"hello"}}],%s}`, usage)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"content\":\"hello\"}}]}\n\n")
	w.(http.Flusher).Flush()
	if body["model"] == "slow" {
		<-r.Context().Done()
		close(u.cancelled)
		return
	}
	fmt.Fprintf(w, "data: {\"choices\":[],%s}\n\ndata: [DONE]\n\n", usage)
}

func newGatewayServer(t *testing.T, usagePath string) (*upstream, *httptest.Server) {
	t.Helper()
	up := &upstream{cancelled: make(chan struct{})}
	provider := httptest.NewServer(up)
	t.Cleanup(provider.Close)

	t.Setenv("TEST_PROVIDER_KEY", providerKey)
	file := filepath.Join(t.TempDir(), "providers.json")
	config := `{"providers":[{"name":"local","base_url":"` + provider.URL + `/v1","api_key_env":"TEST_PROVIDER_KEY"}]}`
	if err := os.WriteFile(file, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	providers, err := gateway.Load(file)
	if err != nil {
		t.Fatal(err)
	}
	usage, err := gateway.OpenUsage(usagePath)
	if err != nil {
		t.Fatal(err)
	}
	_, ts := newKeyServer(t, adminKey)
	ts.Config.Handler.(*Server).SetGateway(gateway.New(providers, usage))
	return up, ts
}

func chatBody(model, extra string) string {
	return `{"model":"` + model + `","messages":[{"role":"user","content":"hi"}]` + extra + `}`
}

func TestGatewayForwardsAndCounts(t *testing.T) {
	path := filepath.Join(t.TempDir(), "usage.json")
	up, ts := newGatewayServer(t, path)
	_, alice := issue(t, ts, "alice")
	_, bob := issue(t, ts, "bob")

	want(t, ts, "wrong", "GET", "/v1/models", "", http.StatusUnauthorized)
	if out := want(t, ts, alice, "GET", "/v1/models", "", http.StatusOK); !strings.Contains(out, `"local/org/big"`) {
		t.Fatalf("models: %s", out)
	}
	if out := want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/org/big", `,"seed":9007199254740993`), http.StatusOK); !strings.Contains(out, "hello") {
		t.Fatalf("chat: %s", out)
	}
	if up.body()["model"] != "org/big" {
		t.Fatalf("provider got model %v", up.body()["model"])
	}
	out := want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/small", `,"stream":true`), http.StatusOK)
	if !strings.Contains(out, "[DONE]") || strings.Contains(out, "prompt_tokens") {
		t.Fatalf("stream without asking for usage: %q", out)
	}
	out = want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/small", `,"stream":true,"stream_options":{"include_usage":true}`), http.StatusOK)
	if !strings.Contains(out, "prompt_tokens") {
		t.Fatalf("stream asking for usage: %q", out)
	}
	want(t, ts, alice, "POST", "/v1/embeddings", `{"model":"local/small","input":"abc"}`, http.StatusOK)
	// A long conversation is allowed here, unlike on other routes.
	want(t, ts, alice, "POST", "/v1/chat/completions", `{"model":"local/small","messages":[{"role":"user","content":"`+strings.Repeat("x", 2<<20)+`"}]}`, http.StatusOK)
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/small", `,"x":"`+strings.Repeat("x", gateway.MaxBody)+`"`), http.StatusRequestEntityTooLarge)

	out = want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/boom", ""), http.StatusInternalServerError)
	if strings.Contains(out, providerKey) || !strings.Contains(out, "[key]") {
		t.Fatalf("provider key leaked: %s", out)
	}
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/redirect", ""), http.StatusBadGateway)
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("other/small", ""), http.StatusNotFound)
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("small", ""), http.StatusNotFound)
	want(t, ts, alice, "POST", "/v1/chat/completions", `[]`, http.StatusBadRequest)

	// Five calls succeeded with 15 tokens each.
	out = want(t, ts, alice, "GET", "/v1/usage", "", http.StatusOK)
	if !strings.Contains(out, `"tokens":75`) {
		t.Fatalf("usage: %s", out)
	}
	if out := want(t, ts, bob, "GET", "/v1/usage", "", http.StatusOK); !strings.Contains(out, `"tokens":0`) || strings.Contains(out, "local/") {
		t.Fatalf("bob sees alice's usage: %s", out)
	}
	want(t, ts, alice, "GET", "/v1/admin/usage", "", http.StatusForbidden)
	if out := want(t, ts, adminKey, "GET", "/v1/admin/usage", "", http.StatusOK); !strings.Contains(out, `"alice"`) {
		t.Fatalf("admin usage: %s", out)
	}
	// Totals survive a restart.
	again, err := gateway.OpenUsage(path)
	if err != nil {
		t.Fatal(err)
	}
	if got := again.Tokens(time.Now().UTC().Format("2006-01"), "alice"); got != 75 {
		t.Fatalf("stored tokens: %d", got)
	}
}

func TestGatewayTokenBudget(t *testing.T) {
	up, ts := newGatewayServer(t, "")
	_, alice := issue(t, ts, "alice")
	setLimits(t, ts, "alice", `{"max_monthly_tokens":100}`)

	// With no maximum named, the default reply size does not fit.
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/small", ""), http.StatusPaymentRequired)
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/small", `,"max_tokens":50`), http.StatusOK)
	if _, set := up.body()["max_completion_tokens"]; set {
		t.Fatal("a maximum was added although the caller named one")
	}
	setLimits(t, ts, "alice", `{"max_monthly_tokens":100000}`)
	want(t, ts, alice, "POST", "/v1/chat/completions", chatBody("local/small", ""), http.StatusOK)
	if up.body()["max_completion_tokens"] != float64(gateway.DefaultMaxOutput) {
		t.Fatalf("maximum not set: %v", up.body()["max_completion_tokens"])
	}

	// 30 tokens are used. Room for one more call of this size, not several.
	setLimits(t, ts, "alice", `{"max_monthly_tokens":1100}`)
	var wg sync.WaitGroup
	var mu sync.Mutex
	codes := map[int]int{}
	ctxBody := chatBody("local/slow", `,"stream":true,"max_tokens":1000`)
	var open []*http.Response
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, _ := http.NewRequest("POST", ts.URL+"/v1/chat/completions", strings.NewReader(ctxBody))
			req.Header.Set("Authorization", "Bearer "+alice)
			res, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Error(err)
				return
			}
			mu.Lock()
			codes[res.StatusCode]++
			open = append(open, res)
			mu.Unlock()
		}()
	}
	wg.Wait()
	if codes[http.StatusOK] != 1 || codes[http.StatusPaymentRequired] != 5 {
		t.Fatalf("parallel calls: %v", codes)
	}
	// Hanging up stops the provider, and what was produced is counted.
	for _, res := range open {
		if res.StatusCode == http.StatusOK {
			buf := make([]byte, 16)
			_, _ = io.ReadFull(res.Body, buf)
		}
		res.Body.Close()
	}
	select {
	case <-up.cancelled:
	case <-time.After(5 * time.Second):
		t.Fatal("the provider was not stopped")
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		out := want(t, ts, alice, "GET", "/v1/usage", "", http.StatusOK)
		if strings.Contains(out, `"estimated":1`) {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("the dropped call was not recorded: %s", out)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func TestGatewayOffByDefault(t *testing.T) {
	reg := sandbox.NewRegistry()
	mem, err := memory.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { mem.Close() })
	cps, err := timetravel.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(NewServer(nil, reg, mem, guard.New(), cps))
	t.Cleanup(ts.Close)
	want(t, ts, "", "GET", "/v1/models", "", http.StatusNotFound)
}
