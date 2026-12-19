package push

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/digibranders/status-board/agent/internal/wire"
)

var (
	// ErrUnauthorized indicates the server rejected the token with 401.
	ErrUnauthorized = errors.New("unauthorized")
	// ErrRejected indicates the server rejected the payload with a non-retryable 4xx status.
	ErrRejected = errors.New("rejected")
)

// Client pushes gzipped JSON payloads to Status Board over HTTP(S).
type Client struct {
	url        string
	token      string
	httpClient *http.Client
}

// New creates a push Client targeting url with bearer token.
func New(url, token string, hc *http.Client) *Client {
	if hc == nil {
		hc = &http.Client{Timeout: 10 * time.Second}
	}
	return &Client{
		url:        url,
		token:      token,
		httpClient: hc,
	}
}

// Send marshals, gzips, and POSTs p.
func (c *Client) Send(ctx context.Context, p wire.Payload) error {
	raw, err := json.Marshal(p)
	if err != nil {
		return err
	}

	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	if _, err := gz.Write(raw); err != nil {
		_ = gz.Close()
		return err
	}
	if err := gz.Close(); err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.url, &buf)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Content-Encoding", "gzip")
	req.Header.Set("Authorization", "Bearer "+c.token)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return nil
	}
	if resp.StatusCode == http.StatusUnauthorized {
		return ErrUnauthorized
	}
	if resp.StatusCode == http.StatusTooManyRequests {
		return fmt.Errorf("rate limited: status %d", resp.StatusCode)
	}
	if resp.StatusCode >= 400 && resp.StatusCode < 500 {
		return fmt.Errorf("%w: status %d", ErrRejected, resp.StatusCode)
	}
	return fmt.Errorf("server error: status %d", resp.StatusCode)
}
