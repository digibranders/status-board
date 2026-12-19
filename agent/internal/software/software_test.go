package software

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/digibranders/status-board/agent/internal/wire"
)

func TestParseVersionNginx(t *testing.T) {
	got := ParseVersion("nginx", "nginx version: nginx/1.24.0 (Ubuntu)")
	if got != "1.24.0" {
		t.Fatalf("want 1.24.0, got %q", got)
	}
}

func TestParseVersionNodeStripsV(t *testing.T) {
	got := ParseVersion("node", "v24.14.0\n")
	if got != "24.14.0" {
		t.Fatalf("want 24.14.0, got %q", got)
	}
}

func TestParseVersionSshd(t *testing.T) {
	got := ParseVersion("sshd", "OpenSSH_9.6p1 Ubuntu-3ubuntu13.5, OpenSSL 3.0.13 30 Jan 2024")
	if got != "9.6p1" {
		t.Fatalf("want 9.6p1, got %q", got)
	}
}

func TestMissingBinarySkipped(t *testing.T) {
	orig := Allowlist
	Allowlist = []Probe{
		{Name: "definitely-not-a-real-binary-xyz123", Args: []string{"--version"}},
	}
	defer func() { Allowlist = orig }()

	sw, _ := Collect(context.Background(), []wire.Software{
		{Name: "redis", Version: "7", Source: "docker-image"},
	})
	if len(sw) != 1 || sw[0].Name != "redis" {
		t.Fatalf("expected only docker software when binary missing, got %+v", sw)
	}
}

func TestOSReleasePrettyName(t *testing.T) {
	dir := t.TempDir()
	osRelease := filepath.Join(dir, "os-release")
	kernelFile := filepath.Join(dir, "osrelease")
	rebootFile := filepath.Join(dir, "reboot-required")
	meminfo := filepath.Join(dir, "meminfo")
	uptime := filepath.Join(dir, "uptime")

	if err := os.WriteFile(osRelease, []byte("NAME=\"Ubuntu\"\nPRETTY_NAME=\"Ubuntu 24.04.1 LTS\"\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(kernelFile, []byte("6.8.0-45-generic\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(rebootFile, []byte("*** System restart required ***\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(meminfo, []byte("MemTotal:       16384000 kB\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(uptime, []byte("12345.67 98765.43\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	facts := readFacts(osRelease, kernelFile, rebootFile, meminfo, uptime)
	if facts.OS != "Ubuntu 24.04.1 LTS" {
		t.Fatalf("want Ubuntu 24.04.1 LTS, got %q", facts.OS)
	}
	if facts.Kernel != "6.8.0-45-generic" {
		t.Fatalf("want kernel 6.8.0-45-generic, got %q", facts.Kernel)
	}
	if !facts.RebootRequired {
		t.Fatal("expected reboot_required true")
	}
	if facts.MemTotal != 16384000*1024 {
		t.Fatalf("want MemTotal %d, got %d", 16384000*1024, facts.MemTotal)
	}
	if facts.UptimeS != 12345 {
		t.Fatalf("want UptimeS 12345, got %d", facts.UptimeS)
	}
}
