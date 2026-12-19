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

func TestParseMarksJobs(t *testing.T) {
	out := `Id=oyechats-autodeploy.service
ActiveState=inactive
NRestarts=0
Type=oneshot
TriggeredBy=oyechats-autodeploy.timer

Id=nightly.service
ActiveState=inactive
NRestarts=0
Type=simple
TriggeredBy=nightly.timer

Id=setup.service
ActiveState=active
NRestarts=0
Type=oneshot
TriggeredBy=

Id=fynix-api.service
ActiveState=active
NRestarts=0
Type=simple
TriggeredBy=
`
	m := Parse(out)
	if !m["oyechats-autodeploy.service"].Job {
		t.Fatalf("a oneshot unit started by a timer is a job")
	}
	if !m["nightly.service"].Job {
		t.Fatalf("a unit started by a timer is a job even when it is not oneshot")
	}
	if !m["setup.service"].Job {
		t.Fatalf("a oneshot unit is a job")
	}
	if m["fynix-api.service"].Job {
		t.Fatalf("a long-running service is not a job")
	}
}
