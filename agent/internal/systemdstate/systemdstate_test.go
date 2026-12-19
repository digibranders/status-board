package systemdstate

import "testing"

func TestParseBlocks(t *testing.T) {
	out := `Id=fynix-api.service
ActiveState=active
NRestarts=3

Id=nginx.service
ActiveState=active
NRestarts=0
`
	m := Parse(out)
	if len(m) != 2 {
		t.Fatalf("expected 2 units, got %d (%+v)", len(m), m)
	}
	fynix := m["fynix-api.service"]
	if fynix.Active != "running" || fynix.Restarts != 3 {
		t.Fatalf("unexpected fynix state: %+v", fynix)
	}
	nginx := m["nginx.service"]
	if nginx.Active != "running" || nginx.Restarts != 0 {
		t.Fatalf("unexpected nginx state: %+v", nginx)
	}
}

func TestParseMissingNRestartsIsZero(t *testing.T) {
	out := `Id=worker.service
ActiveState=inactive
`
	m := Parse(out)
	w, ok := m["worker.service"]
	if !ok {
		t.Fatalf("expected worker.service in map")
	}
	if w.Restarts != 0 {
		t.Fatalf("expected Restarts 0, got %d", w.Restarts)
	}
	if w.Active != "stopped" {
		t.Fatalf("expected stopped for inactive, got %q", w.Active)
	}
}

func TestFailedStateMapsToFailed(t *testing.T) {
	out := `Id=broken.service
ActiveState=failed
NRestarts=12
`
	m := Parse(out)
	b, ok := m["broken.service"]
	if !ok {
		t.Fatalf("expected broken.service")
	}
	if b.Active != "failed" {
		t.Fatalf("expected failed, got %q", b.Active)
	}
	if b.Restarts != 12 {
		t.Fatalf("expected Restarts 12, got %d", b.Restarts)
	}
}
