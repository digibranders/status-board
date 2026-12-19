package cgroups

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/digibranders/status-board/agent/internal/wire"
)

func copyTree(t *testing.T, src, dst string) {
	t.Helper()
	err := filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		target := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		return os.WriteFile(target, data, 0o644)
	})
	if err != nil {
		t.Fatalf("copyTree %s -> %s: %v", src, dst, err)
	}
}

func findWorkload(ws []wire.Workload, kind, name string) (wire.Workload, bool) {
	for _, w := range ws {
		if w.Kind == kind && w.Name == name {
			return w, true
		}
	}
	return wire.Workload{}, false
}

func TestSystemdUnitUsesServiceName(t *testing.T) {
	root := t.TempDir()
	copyTree(t, "testdata", root)

	c := New(filepath.Join(root, "cgroup"), filepath.Join(root, "proc"))
	c.SetPasswdPath(filepath.Join(root, "etc", "passwd"))

	ws, err := c.Sample(time.Unix(1700000000, 0))
	if err != nil {
		t.Fatalf("Sample: %v", err)
	}
	w, ok := findWorkload(ws, "systemd", "fynix-api.service")
	if !ok {
		t.Fatalf("expected fynix-api.service, got %+v", ws)
	}
	if w.User != "fynix" {
		t.Fatalf("expected user fynix, got %q", w.User)
	}
}

func TestCPUMillicoresFromUsageDelta(t *testing.T) {
	root := t.TempDir()
	copyTree(t, "testdata", root)

	c := New(filepath.Join(root, "cgroup"), filepath.Join(root, "proc"))
	c.SetPasswdPath(filepath.Join(root, "etc", "passwd"))

	t0 := time.Unix(1700000000, 0)
	if _, err := c.Sample(t0); err != nil {
		t.Fatalf("first Sample: %v", err)
	}

	cpuPath := filepath.Join(root, "cgroup", "system.slice", "fynix-api.service", "cpu.stat")
	if err := os.WriteFile(cpuPath, []byte("usage_usec 13000000\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	ws, err := c.Sample(t0.Add(30 * time.Second))
	if err != nil {
		t.Fatalf("second Sample: %v", err)
	}
	w, ok := findWorkload(ws, "systemd", "fynix-api.service")
	if !ok {
		t.Fatalf("missing fynix-api.service")
	}
	if w.CPUMillicores != 100 {
		t.Fatalf("expected 100 millicores, got %d", w.CPUMillicores)
	}
}

func TestOOMKillsFromMemoryEvents(t *testing.T) {
	root := t.TempDir()
	copyTree(t, "testdata", root)

	c := New(filepath.Join(root, "cgroup"), filepath.Join(root, "proc"))
	ws, err := c.Sample(time.Unix(1700000000, 0))
	if err != nil {
		t.Fatalf("Sample: %v", err)
	}
	w, ok := findWorkload(ws, "systemd", "fynix-api.service")
	if !ok {
		t.Fatalf("missing fynix-api.service")
	}
	if w.OOMKills != 2 {
		t.Fatalf("expected OOMKills 2, got %d", w.OOMKills)
	}
}

func TestDockerScopeGivesShortID(t *testing.T) {
	root := t.TempDir()
	copyTree(t, "testdata", root)

	c := New(filepath.Join(root, "cgroup"), filepath.Join(root, "proc"))
	ws, err := c.Sample(time.Unix(1700000000, 0))
	if err != nil {
		t.Fatalf("Sample: %v", err)
	}
	if _, ok := findWorkload(ws, "docker", "abc123def456"); !ok {
		t.Fatalf("expected docker abc123def456, got %+v", ws)
	}
	if _, ok := findWorkload(ws, "podman", "def456abc789"); !ok {
		t.Fatalf("expected podman def456abc789, got %+v", ws)
	}
}

func TestIgnoresSliceAndSessionCgroups(t *testing.T) {
	root := t.TempDir()
	copyTree(t, "testdata", root)

	// Add user.slice, init.scope, session-1.scope, and nested escaped slice with a service inside.
	for _, dir := range []string{
		filepath.Join(root, "cgroup", "user.slice", "user-1000.slice"),
		filepath.Join(root, "cgroup", "init.scope"),
		filepath.Join(root, "cgroup", "system.slice", "session-1.scope"),
		filepath.Join(root, "cgroup", "system.slice", `system-firstfold\x2dwebsite.slice`, "firstfold-web.service"),
	} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "memory.current"), []byte("1024\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	c := New(filepath.Join(root, "cgroup"), filepath.Join(root, "proc"))
	ws, err := c.Sample(time.Unix(1700000000, 0))
	if err != nil {
		t.Fatalf("Sample: %v", err)
	}
	for _, w := range ws {
		if w.Name == "user.slice" || w.Name == "user-1000.slice" || w.Name == "init.scope" || w.Name == "session-1.scope" || w.Name == "system.slice" {
			t.Fatalf("unexpected slice or session workload: %+v", w)
		}
	}
	if _, ok := findWorkload(ws, "systemd", "firstfold-web.service"); !ok {
		t.Fatalf("expected nested service firstfold-web.service, got %+v", ws)
	}
}

func TestCapsAt256ByMemory(t *testing.T) {
	root := t.TempDir()
	sysSlice := filepath.Join(root, "cgroup", "system.slice")
	procRoot := filepath.Join(root, "proc")
	if err := os.MkdirAll(sysSlice, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(procRoot, 0o755); err != nil {
		t.Fatal(err)
	}

	for i := 1; i <= 300; i++ {
		unitDir := filepath.Join(sysSlice, fmt.Sprintf("svc-%03d.service", i))
		if err := os.MkdirAll(unitDir, 0o755); err != nil {
			t.Fatal(err)
		}
		mem := fmt.Sprintf("%d\n", i*1024)
		if err := os.WriteFile(filepath.Join(unitDir, "memory.current"), []byte(mem), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	c := New(filepath.Join(root, "cgroup"), procRoot)
	ws, err := c.Sample(time.Unix(1700000000, 0))
	if err != nil {
		t.Fatalf("Sample: %v", err)
	}
	if len(ws) != 256 {
		t.Fatalf("expected 256 workloads, got %d", len(ws))
	}
	if ws[0].Name != "svc-300.service" {
		t.Fatalf("expected largest memory workload svc-300.service first, got %s", ws[0].Name)
	}
	if ws[255].Name != "svc-045.service" {
		t.Fatalf("expected smallest kept workload svc-045.service last, got %s", ws[255].Name)
	}
}
