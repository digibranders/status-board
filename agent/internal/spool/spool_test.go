package spool

import (
	"testing"

	"github.com/digibranders/status-board/agent/internal/wire"
)

func TestSpoolKeepsNewest120(t *testing.T) {
	dir := t.TempDir()
	sp, err := Open(dir, 120)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}

	for i := 1; i <= 130; i++ {
		if err := sp.Add(wire.Sample{TS: int64(i)}); err != nil {
			t.Fatalf("Add %d: %v", i, err)
		}
	}

	got, _ := sp.Take(200)
	if len(got) != 120 {
		t.Fatalf("expected 120 samples, got %d", len(got))
	}
	if got[0].TS != 11 || got[119].TS != 130 {
		t.Fatalf("expected TS 11..130, got %d..%d", got[0].TS, got[119].TS)
	}
}

func TestSpoolSurvivesReopen(t *testing.T) {
	dir := t.TempDir()
	sp, err := Open(dir, 120)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	if err := sp.Add(wire.Sample{TS: 100}); err != nil {
		t.Fatal(err)
	}
	if err := sp.Add(wire.Sample{TS: 200}); err != nil {
		t.Fatal(err)
	}

	sp2, err := Open(dir, 120)
	if err != nil {
		t.Fatalf("Reopen: %v", err)
	}
	got, _ := sp2.Take(10)
	if len(got) != 2 || got[0].TS != 100 || got[1].TS != 200 {
		t.Fatalf("unexpected reopened samples: %+v", got)
	}
}

func TestCommitRemovesTaken(t *testing.T) {
	dir := t.TempDir()
	sp, err := Open(dir, 120)
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 5; i++ {
		if err := sp.Add(wire.Sample{TS: int64(i)}); err != nil {
			t.Fatal(err)
		}
	}

	taken, commit := sp.Take(3)
	if len(taken) != 3 || taken[0].TS != 1 || taken[2].TS != 3 {
		t.Fatalf("unexpected taken: %+v", taken)
	}
	commit()

	rest, _ := sp.Take(10)
	if len(rest) != 2 || rest[0].TS != 4 || rest[1].TS != 5 {
		t.Fatalf("expected 4, 5 remaining, got %+v", rest)
	}

	// Verify removal persisted across reopen.
	sp2, err := Open(dir, 120)
	if err != nil {
		t.Fatal(err)
	}
	persisted, _ := sp2.Take(10)
	if len(persisted) != 2 || persisted[0].TS != 4 || persisted[1].TS != 5 {
		t.Fatalf("expected 4, 5 after reopen, got %+v", persisted)
	}
}
