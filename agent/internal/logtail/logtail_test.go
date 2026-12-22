package logtail

import (
	"context"
	"strings"
	"testing"

	"github.com/digibranders/statusboard/agent/internal/systemdstate"
)

type states = map[string]systemdstate.State

func TestScrub(t *testing.T) {
	for _, line := range []string{
		"connect postgres://app:hunter2secret@db:5432/x",
		`{"password": "hunter2secret"}`,
		"DB_PASSWORD=hunter2secret next",
		"Authorization: Bearer hunter2secret.abc",
		"token eyJhbGciOiJI.hunter2secret.sig",
		"key sk-hunter2secrethunter2secret",
		"-----BEGIN PRIVATE KEY-----\nhunter2secret\n-----END PRIVATE KEY-----",
		"mail to hunter2secret@example.com",
	} {
		if got := Scrub(line); strings.Contains(got, "hunter2secret") {
			t.Errorf("%q kept the secret: %q", line, got)
		}
	}
	if got := Scrub("listen tcp :8080: bind: address already in use"); !strings.Contains(got, "address already in use") {
		t.Errorf("removed too much: %q", got)
	}
}

func TestCheckReportsAFailureOnce(t *testing.T) {
	reads := 0
	w := Watcher{Read: func(context.Context, string) (string, error) {
		reads++
		return strings.Repeat("line\n", 80) + "the end", nil
	}}
	ctx := context.Background()

	if logs := w.Check(ctx, states{"old.service": {Active: "failed"}, "app.service": {Active: "running"}}); logs != nil {
		t.Fatalf("an old failure was reported: %v", logs)
	}
	failed := states{"old.service": {Active: "failed"}, "app.service": {Active: "failed"}}
	logs := w.Check(ctx, failed)
	if len(logs) != 1 || logs[0].Unit != "app.service" || len(logs[0].Lines) != 50 || logs[0].Lines[49] != "the end" {
		t.Fatalf("got %+v", logs)
	}
	if logs = w.Check(ctx, failed); logs != nil || reads != 1 {
		t.Fatalf("reported twice: %v, %d reads", logs, reads)
	}
}
