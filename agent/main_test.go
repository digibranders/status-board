package main

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/digibranders/status-board/agent/internal/wire"
)

func setupFakeRoots(t *testing.T) (procRoot string, cgroupRoot string) {
	t.Helper()
	dir := t.TempDir()
	procRoot = filepath.Join(dir, "proc")
	cgroupRoot = filepath.Join(dir, "cgroup")

	if err := os.MkdirAll(filepath.Join(procRoot, "net"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(procRoot, "sys", "kernel"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(cgroupRoot, "system.slice", "app.service"), 0o755); err != nil {
		t.Fatal(err)
	}

	write := func(p, content string) {
		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(procRoot, "stat"), "cpu 100 0 50 500 0 0 0 0 0 0\ncpu0 100 0 50 500 0 0 0 0 0 0\n")
	write(filepath.Join(procRoot, "meminfo"), "MemTotal: 4096000 kB\nMemAvailable: 2048000 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n")
	write(filepath.Join(procRoot, "loadavg"), "0.10 0.10 0.10 1/50 100\n")
	write(filepath.Join(procRoot, "uptime"), "1000.00 2000.00\n")
	write(filepath.Join(procRoot, "sys", "kernel", "osrelease"), "6.8.0\n")
	write(filepath.Join(procRoot, "diskstats"), "")
	write(filepath.Join(procRoot, "net", "dev"), "Inter-|\n face |\n")
	write(filepath.Join(cgroupRoot, "system.slice", "app.service", "cpu.stat"), "usage_usec 1000\n")
	write(filepath.Join(cgroupRoot, "system.slice", "app.service", "memory.current"), "1048576\n")
	write(filepath.Join(cgroupRoot, "system.slice", "app.service", "memory.events"), "oom_kill 0\n")
	write(filepath.Join(cgroupRoot, "system.slice", "app.service", "io.stat"), "")
	write(filepath.Join(cgroupRoot, "system.slice", "app.service", "cgroup.procs"), "")

	return procRoot, cgroupRoot
}

func decodePayload(r *http.Request) (wire.Payload, error) {
	gz, err := gzip.NewReader(r.Body)
	if err != nil {
		return wire.Payload{}, err
	}
	defer gz.Close()
	raw, err := io.ReadAll(gz)
	if err != nil {
		return wire.Payload{}, err
	}
	var p wire.Payload
	err = json.Unmarshal(raw, &p)
	return p, err
}

func TestRunPushesSamplesToServer(t *testing.T) {
	procRoot, cgroupRoot := setupFakeRoots(t)

	var mu sync.Mutex
	var payloads []wire.Payload

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p, err := decodePayload(r)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		mu.Lock()
		payloads = append(payloads, p)
		count := len(payloads)
		mu.Unlock()
		w.WriteHeader(http.StatusAccepted)
		if count >= 2 {
			cancel()
		}
	}))
	defer srv.Close()

	cfg := Config{
		URL:        srv.URL,
		Token:      "sbs_test_token_1234567890",
		Interval:   50 * time.Millisecond,
		SpoolDir:   t.TempDir(),
		ProcRoot:   procRoot,
		CgroupRoot: cgroupRoot,
		HTTPClient: srv.Client(),
	}
	if err := run(ctx, cfg); err != nil && !errors.Is(err, context.Canceled) {
		t.Fatalf("run: %v", err)
	}

	mu.Lock()
	defer mu.Unlock()
	if len(payloads) < 2 {
		t.Fatalf("expected at least 2 payloads, got %d", len(payloads))
	}
	for i, p := range payloads {
		if p.V != 1 {
			t.Fatalf("payload %d: expected v=1, got %d", i, p.V)
		}
	}
	if payloads[0].Facts == nil {
		t.Fatal("expected Facts on first payload")
	}
}

func TestRunBuffersWhileServerDown(t *testing.T) {
	procRoot, cgroupRoot := setupFakeRoots(t)

	var attempts atomic.Int32
	var mu sync.Mutex
	var firstSuccess wire.Payload

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := attempts.Add(1)
		if n <= 2 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		p, err := decodePayload(r)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		mu.Lock()
		firstSuccess = p
		mu.Unlock()
		w.WriteHeader(http.StatusAccepted)
		cancel()
	}))
	defer srv.Close()

	var tick atomic.Int64
	baseTS := time.Unix(1700000000, 0)

	cfg := Config{
		URL:        srv.URL,
		Token:      "sbs_test_token_1234567890",
		Interval:   50 * time.Millisecond,
		SpoolDir:   t.TempDir(),
		ProcRoot:   procRoot,
		CgroupRoot: cgroupRoot,
		HTTPClient: srv.Client(),
		Now: func() time.Time {
			n := tick.Add(1)
			return baseTS.Add(time.Duration(n) * 30 * time.Second)
		},
	}
	if err := run(ctx, cfg); err != nil && !errors.Is(err, context.Canceled) {
		t.Fatalf("run: %v", err)
	}

	mu.Lock()
	defer mu.Unlock()
	if len(firstSuccess.Samples) < 3 {
		t.Fatalf("expected at least 3 buffered samples on first 200, got %d", len(firstSuccess.Samples))
	}
	for i := 1; i < len(firstSuccess.Samples); i++ {
		if firstSuccess.Samples[i].TS <= firstSuccess.Samples[i-1].TS {
			t.Fatalf("samples not strictly increasing: %+v", firstSuccess.Samples)
		}
	}
}

func TestUnitFileHasLimits(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("dist", "status-board-agent.service"))
	if err != nil {
		t.Fatalf("read unit file: %v", err)
	}
	text := string(data)
	for _, want := range []string{
		"User=status-board-agent",
		"MemoryMax=40M",
		"CPUQuota=10%",
		"NoNewPrivileges=yes",
		"ProtectSystem=strict",
		"ReadWritePaths=/var/lib/status-board-agent",
		"Restart=always",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("unit file missing %q", want)
		}
	}
}
