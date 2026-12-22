// Package logtail reads the last lines a systemd unit wrote when it fails.
package logtail

import (
	"context"
	"os/exec"
	"regexp"
	"strings"
	"time"

	"github.com/digibranders/statusboard/agent/internal/systemdstate"
	"github.com/digibranders/statusboard/agent/internal/wire"
)

const (
	maxLines      = 50
	maxLineLength = 500
	maxUnits      = 5
)

var secrets = []struct {
	pattern *regexp.Regexp
	with    string
}{
	{regexp.MustCompile(`(?s)-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(-----END [A-Z ]*PRIVATE KEY-----|$)`), "[removed]"},
	{regexp.MustCompile(`(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}`), "$1 [removed]"},
	{regexp.MustCompile(`(?i)([\w.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|authorization|credential|cookie)[\w.-]*["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)`), "$1[removed]"},
	{regexp.MustCompile(`([a-zA-Z][a-zA-Z0-9+.-]*://)[^/\s:@]*:[^/\s@]+@`), "$1[removed]@"},
	{regexp.MustCompile(`\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*`), "[removed]"},
	{regexp.MustCompile(`\b(?:sk|pk|rk|ghp|gho|ghs|xox[abprs]|xkeysib|AKIA)[-_]?[A-Za-z0-9_-]{16,}`), "[removed]"},
	{regexp.MustCompile(`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`), "[email]"},
}

// Scrub removes what looks like a secret or an email address, so it never leaves the server.
func Scrub(text string) string {
	for _, s := range secrets {
		text = s.pattern.ReplaceAllString(text, s.with)
	}
	return text
}

// Reader returns the raw last lines of a unit.
type Reader func(ctx context.Context, unit string) (string, error)

// Journal asks journalctl. It needs the systemd-journal group.
func Journal(ctx context.Context, unit string) (string, error) {
	runCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	out, err := exec.CommandContext(runCtx, "journalctl", "--unit="+unit, "--lines=50", "--output=short-iso", "--no-hostname", "--no-pager", "--quiet").Output()
	return string(out), err
}

// Watcher remembers which units had failed, to report each failure once.
type Watcher struct {
	Read   Reader
	failed map[string]bool
}

// Check takes the state of all units, as a failed unit has no cgroup and so is no workload. It returns the log of every unit that failed since the last call.
// Units that had failed before the agent started are left out, as nobody is waiting for those.
func (w *Watcher) Check(ctx context.Context, units map[string]systemdstate.State) []wire.Log {
	first := w.failed == nil
	now := map[string]bool{}
	var logs []wire.Log
	for name, state := range units {
		if state.Active != "failed" {
			continue
		}
		now[name] = true
		if first || w.failed[name] || len(logs) >= maxUnits {
			continue
		}
		out, err := w.Read(ctx, name)
		if err != nil || strings.TrimSpace(out) == "" {
			continue
		}
		logs = append(logs, wire.Log{Unit: name, Lines: tail(Scrub(out))})
	}
	w.failed = now
	return logs
}

func tail(text string) []string {
	lines := strings.Split(strings.TrimSpace(text), "\n")
	if len(lines) > maxLines {
		lines = lines[len(lines)-maxLines:]
	}
	for i, line := range lines {
		if len(line) > maxLineLength {
			lines[i] = strings.ToValidUTF8(line[:maxLineLength], "")
		}
	}
	return lines
}
