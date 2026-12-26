// Package gateway forwards OpenAI-compatible model calls to the providers
// the operator configured, and counts the tokens each tenant uses. A model
// is named "provider/model". Prompts and replies are not stored.
package gateway

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

// Provider is one OpenAI-compatible API: a vendor, or a model server on the
// operator's own hardware.
type Provider struct {
	Name    string `json:"name"`
	BaseURL string `json:"base_url"`
	// APIKeyEnv names the environment variable holding the provider's key,
	// so the key stays out of the file. Empty for a server that needs none.
	APIKeyEnv string `json:"api_key_env,omitempty"`

	key string
}

// Gateway holds the configured providers and the usage ledger.
type Gateway struct {
	providers []Provider
	usage     *Usage
	client    *http.Client
	now       func() time.Time
}

const (
	// MaxBody is the largest request the gateway routes accept.
	MaxBody = 4 << 20
	// DefaultMaxOutput is set on a budgeted call that names no maximum.
	DefaultMaxOutput = 4096

	maxReply = 64 << 20
)

var providerName = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,30}$`)

// Load reads the providers file:
//
//	{"providers": [{"name": "local", "base_url": "http://10.0.0.5:8000/v1",
//	                "api_key_env": "LOCAL_MODEL_KEY"}]}
func Load(path string) ([]Provider, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("gateway: %w", err)
	}
	var file struct {
		Providers []Provider `json:"providers"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&file); err != nil {
		return nil, fmt.Errorf("gateway: parse %s: %w", path, err)
	}
	seen := map[string]bool{}
	for i := range file.Providers {
		p := &file.Providers[i]
		if !providerName.MatchString(p.Name) || seen[p.Name] {
			return nil, fmt.Errorf("gateway: provider names must be unique, lower-case letters, digits and dashes: %q", p.Name)
		}
		seen[p.Name] = true
		u, err := url.Parse(p.BaseURL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.RawQuery != "" {
			return nil, fmt.Errorf("gateway: provider %q needs an http or https base_url", p.Name)
		}
		p.BaseURL = strings.TrimRight(p.BaseURL, "/")
		if p.APIKeyEnv != "" {
			if p.key = os.Getenv(p.APIKeyEnv); p.key == "" {
				return nil, fmt.Errorf("gateway: provider %q: %s is not set", p.Name, p.APIKeyEnv)
			}
		}
	}
	return file.Providers, nil
}

// New returns a gateway over providers, recording into usage.
func New(providers []Provider, usage *Usage) *Gateway {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = 2 * time.Minute
	return &Gateway{
		providers: providers,
		usage:     usage,
		now:       time.Now,
		client: &http.Client{
			Transport: transport,
			// A redirect could carry the provider key somewhere else.
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
}

// Usage is the ledger the gateway writes to.
func (g *Gateway) Usage() *Usage { return g.usage }

// Month is the current budget month, in UTC.
func (g *Gateway) Month() string { return g.now().UTC().Format("2006-01") }

func (g *Gateway) request(ctx context.Context, p Provider, method, path string, body []byte) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, p.BaseURL+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if p.key != "" {
		req.Header.Set("Authorization", "Bearer "+p.key)
	}
	return g.client.Do(req)
}

// Model is an entry in the model list.
type Model struct {
	ID      string `json:"id"`
	Object  string `json:"object"`
	OwnedBy string `json:"owned_by"`
}

// Models asks every provider for its models. One that does not answer is
// left out and logged.
func (g *Gateway) Models(ctx context.Context) []Model {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	lists := make([][]Model, len(g.providers))
	done := make(chan struct{})
	for i, p := range g.providers {
		go func() {
			defer func() { done <- struct{}{} }()
			res, err := g.request(ctx, p, http.MethodGet, "/models", nil)
			if err != nil {
				log.Printf("gateway: list models of %s: %v", p.Name, err)
				return
			}
			defer res.Body.Close()
			var body struct {
				Data []struct {
					ID string `json:"id"`
				} `json:"data"`
			}
			if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&body); err != nil {
				log.Printf("gateway: list models of %s: %v", p.Name, err)
				return
			}
			for _, m := range body.Data {
				if m.ID != "" {
					lists[i] = append(lists[i], Model{ID: p.Name + "/" + m.ID, Object: "model", OwnedBy: p.Name})
				}
			}
		}()
	}
	for range g.providers {
		<-done
	}
	out := []Model{}
	for _, list := range lists {
		out = append(out, list...)
	}
	return out
}

// Error is a refusal with the status to send.
type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string { return e.Message }

// Reserve claims tokens of the tenant's monthly budget, or reports that they
// do not fit. It is nil for a tenant without a budget.
type Reserve func(tokens int) (release func(), ok bool)

// Forward sends one call ("/chat/completions" or "/embeddings") for tenant
// and writes the reply. A returned *Error means nothing was written.
func (g *Gateway) Forward(w http.ResponseWriter, r *http.Request, path, tenant string, reserve Reserve) error {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBody))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return &Error{http.StatusRequestEntityTooLarge, "request too large"}
		}
		return &Error{http.StatusBadRequest, "could not read the request"}
	}
	var body map[string]any
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber() // large integers, such as seeds, pass through unchanged
	if err := dec.Decode(&body); err != nil || body == nil {
		return &Error{http.StatusBadRequest, "body must be a JSON object"}
	}
	name, _ := body["model"].(string)
	slug, model, found := strings.Cut(name, "/")
	var provider *Provider
	for i := range g.providers {
		if found && model != "" && g.providers[i].Name == slug {
			provider = &g.providers[i]
		}
	}
	if provider == nil || len(name) > 200 {
		return &Error{http.StatusNotFound, `unknown provider: name the model as "provider/model" (GET /v1/models lists them)`}
	}

	chat := path == "/chat/completions"
	streaming := chat && body["stream"] == true
	options, _ := body["stream_options"].(map[string]any)
	wantsUsage := options != nil && options["include_usage"] == true
	body["model"] = model
	if streaming {
		if options == nil {
			options = map[string]any{}
		}
		options["include_usage"] = true
		body["stream_options"] = options
	}

	var counted any = body["input"]
	if chat {
		counted = []any{body["messages"], body["tools"]}
	}
	estimatedInput := roughTokens(textLength(counted))

	release := func() {}
	if reserve != nil {
		need := estimatedInput
		if chat {
			most := positive(body["max_completion_tokens"])
			if most == 0 {
				most = positive(body["max_tokens"])
			}
			if most == 0 {
				most = DefaultMaxOutput
				body["max_completion_tokens"] = most
			}
			need += most * max(positive(body["n"]), 1)
		}
		held, ok := reserve(need)
		if !ok {
			return &Error{http.StatusPaymentRequired, "your monthly token budget does not cover this call"}
		}
		release = held
	}
	// Released only after the real figure is recorded.
	defer release()

	month := g.Month()
	record := func(t Totals) {
		t.Requests = 1
		if err := g.usage.add(month, tenant, name, t); err != nil {
			log.Printf("gateway: record usage: %v", err)
		}
	}

	out, err := json.Marshal(body)
	if err != nil {
		return &Error{http.StatusBadRequest, "body must be a JSON object"}
	}
	// The request context ends when the caller goes away, which stops the
	// provider too.
	res, err := g.request(r.Context(), *provider, http.MethodPost, path, out)
	if err != nil {
		log.Printf("gateway: %s: %v", provider.Name, err)
		record(Totals{Errors: 1})
		return &Error{http.StatusBadGateway, fmt.Sprintf("could not reach provider %q", provider.Name)}
	}
	defer res.Body.Close()

	if res.StatusCode < 200 || res.StatusCode >= 300 {
		detail, _ := io.ReadAll(io.LimitReader(res.Body, 500))
		text := string(detail)
		if provider.key != "" {
			text = strings.ReplaceAll(text, provider.key, "[key]")
		}
		status := res.StatusCode
		// A 401 from here would look like a bad BaseConsole key.
		if status == http.StatusUnauthorized || status == http.StatusForbidden || status < 400 {
			status = http.StatusBadGateway
		}
		record(Totals{Errors: 1})
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error":  fmt.Sprintf("provider %q answered %d", provider.Name, res.StatusCode),
			"detail": text,
		})
		return nil
	}

	measured := func(u *tokenUsage, outputChars int) Totals {
		if u != nil && u.Prompt != nil {
			return Totals{InputTokens: max(*u.Prompt, 0), OutputTokens: max(u.Completion, 0)}
		}
		return Totals{InputTokens: estimatedInput, OutputTokens: roughTokens(outputChars), Estimated: 1}
	}

	contentType := res.Header.Get("Content-Type")
	w.Header().Set("Cache-Control", "no-store")
	if !streaming || !strings.Contains(contentType, "text/event-stream") {
		reply, err := io.ReadAll(io.LimitReader(res.Body, maxReply))
		if err != nil {
			log.Printf("gateway: %s: %v", provider.Name, err)
			record(Totals{Errors: 1, InputTokens: estimatedInput, Estimated: 1})
			return &Error{http.StatusBadGateway, fmt.Sprintf("provider %q stopped replying", provider.Name)}
		}
		var parsed struct {
			Usage *tokenUsage `json:"usage"`
		}
		_ = json.Unmarshal(reply, &parsed)
		record(measured(parsed.Usage, len(reply)))
		if contentType != "" {
			w.Header().Set("Content-Type", contentType)
		}
		_, _ = w.Write(reply)
		return nil
	}

	w.Header().Set("Content-Type", contentType)
	usage, chars, streamErr := relay(w, res.Body, wantsUsage)
	t := measured(usage, chars)
	if streamErr != nil && r.Context().Err() == nil {
		log.Printf("gateway: %s: stream: %v", provider.Name, streamErr)
		t.Errors = 1
	}
	record(t)
	return nil
}

type tokenUsage struct {
	Prompt     *int `json:"prompt_tokens"`
	Completion int  `json:"completion_tokens"`
}

// relay passes a stream of server-sent events on line by line, reading the
// token counts on the way. The usage event the gateway asked for is dropped
// if the caller did not ask for it.
func relay(w http.ResponseWriter, body io.Reader, wantsUsage bool) (usage *tokenUsage, chars int, err error) {
	flusher, _ := w.(http.Flusher)
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 64<<10), 1<<20)
	for scanner.Scan() {
		line := scanner.Text()
		if data, ok := strings.CutPrefix(line, "data:"); ok {
			var event struct {
				Usage   *tokenUsage `json:"usage"`
				Choices []struct {
					Delta map[string]json.RawMessage `json:"delta"`
				} `json:"choices"`
			}
			if json.Unmarshal([]byte(data), &event) == nil {
				if event.Usage != nil {
					usage = event.Usage
				}
				for _, c := range event.Choices {
					for _, field := range []string{"content", "reasoning_content", "tool_calls"} {
						if v := c.Delta[field]; len(v) > 0 && string(v) != "null" {
							var s string
							if json.Unmarshal(v, &s) == nil {
								chars += len(s)
							} else {
								chars += len(v)
							}
						}
					}
				}
				if event.Usage != nil && !wantsUsage && len(event.Choices) == 0 {
					continue
				}
			}
		}
		if _, err := io.WriteString(w, line+"\n"); err != nil {
			return usage, chars, err
		}
		// An empty line ends an event.
		if line == "" && flusher != nil {
			flusher.Flush()
		}
	}
	return usage, chars, scanner.Err()
}

// About four characters to a token; used only until the provider reports.
func roughTokens(chars int) int { return (chars + 3) / 4 }

// textLength counts an inline image as a flat 1,000 tokens.
func textLength(v any) int {
	switch t := v.(type) {
	case string:
		if strings.HasPrefix(t, "data:") {
			return 4000
		}
		return len(t)
	case []any:
		n := 0
		for _, item := range t {
			n += textLength(item)
		}
		return n
	case map[string]any:
		n := 0
		for _, item := range t {
			n += textLength(item)
		}
		return n
	case nil:
		return 0
	}
	return 1
}

// positive reads a whole number above zero, capped so sums cannot overflow.
func positive(v any) int {
	n, ok := v.(json.Number)
	if !ok {
		if i, isInt := v.(int); isInt {
			return i
		}
		return 0
	}
	f, err := n.Float64()
	if err != nil || f < 1 {
		return 0
	}
	return int(min(f, 1e9))
}
