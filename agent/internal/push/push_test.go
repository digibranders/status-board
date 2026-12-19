package push

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/digibranders/status-board/agent/internal/wire"
)

func TestSendGzipsAndSetsAuth(t *testing.T) {
	var gotAuth string
	var gotEnc string
	var gotPayload wire.Payload

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotEnc = r.Header.Get("Content-Encoding")
		gz, err := gzip.NewReader(r.Body)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		defer gz.Close()
		raw, err := io.ReadAll(gz)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := json.Unmarshal(raw, &gotPayload); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusAccepted)
	}))
	defer srv.Close()

	c := New(srv.URL, "sbs_test_token_1234567890", srv.Client())
	err := c.Send(context.Background(), wire.Payload{
		V:            1,
		AgentVersion: "0.1.0",
		SentAt:       1700000000,
		Samples:      []wire.Sample{{TS: 1700000000}},
	})
	if err != nil {
		t.Fatalf("Send: %v", err)
	}
	if gotAuth != "Bearer sbs_test_token_1234567890" {
		t.Fatalf("unexpected auth header: %q", gotAuth)
	}
	if gotEnc != "gzip" {
		t.Fatalf("expected Content-Encoding gzip, got %q", gotEnc)
	}
	if gotPayload.V != 1 || len(gotPayload.Samples) != 1 {
		t.Fatalf("unexpected decoded payload: %+v", gotPayload)
	}
}

func TestSend401IsUnauthorized(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer srv.Close()

	c := New(srv.URL, "bad-token", srv.Client())
	err := c.Send(context.Background(), wire.Payload{V: 1})
	if !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("expected ErrUnauthorized, got %v", err)
	}
}

func TestSend500IsRetryable(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()

	c := New(srv.URL, "sbs_token", srv.Client())
	err := c.Send(context.Background(), wire.Payload{V: 1})
	if err == nil {
		t.Fatal("expected error on 500")
	}
	if errors.Is(err, ErrUnauthorized) || errors.Is(err, ErrRejected) {
		t.Fatalf("expected retryable error, got %v", err)
	}
}
