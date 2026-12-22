package posture

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestUpdates(t *testing.T) {
	path := filepath.Join(t.TempDir(), "updates-available")
	if all, security := Updates(path); all != nil || security != nil {
		t.Fatal("a host without the file has no answer")
	}
	write(t, path, "\nExpanded Security Maintenance is not enabled.\n\n23 updates can be applied immediately.\n5 of these updates are standard security updates.\n")
	all, security := Updates(path)
	if *all != 23 || *security != 5 {
		t.Fatalf("got %d and %d", *all, *security)
	}
	write(t, path, "\n1 update can be applied immediately.\n1 of these updates is a standard security update.\n")
	all, security = Updates(path)
	if *all != 1 || *security != 1 {
		t.Fatalf("got %d and %d", *all, *security)
	}
	write(t, path, "\n0 updates can be applied immediately.\n")
	if _, security = Updates(path); *security != 0 {
		t.Fatalf("got %d", *security)
	}
}

func TestOpenPorts(t *testing.T) {
	root := t.TempDir()
	if OpenPorts(root) != nil {
		t.Fatal("no table means no answer")
	}
	head := "  sl  local_address rem_address   st\n"
	write(t, root+"/net/tcp", head+
		"   0: 00000000:0016 00000000:0000 0A\n"+ // 22 on every address
		"   1: 0100007F:1538 00000000:0000 0A\n"+ // 5432 on loopback
		"   2: 00000000:01BB 01020304:0050 01\n") // a connection, not a listener
	write(t, root+"/net/tcp6", head+
		"   0: 00000000000000000000000000000000:1538 0:0 0A\n"+
		"   1: 00000000000000000000000001000000:0BB8 0:0 0A\n"+
		"   2: 0000000000000000FFFF00000100007F:0BB9 0:0 0A\n")
	if got := OpenPorts(root); !reflect.DeepEqual(got, []int{22, 5432}) {
		t.Fatalf("got %v", got)
	}
}
