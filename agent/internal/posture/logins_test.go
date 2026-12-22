package posture

import (
	"reflect"
	"strings"
	"testing"

	"github.com/digibranders/statusboard/agent/internal/wire"
)

func TestParseLogins(t *testing.T) {
	text := strings.Join([]string{
		"Accepted publickey for deploy from 10.0.0.5 port 5022 ssh2: ED25519 SHA256:abc",
		"Accepted publickey for deploy from 10.0.0.5 port 5023 ssh2: ED25519 SHA256:abc",
		"Invalid user admin from 203.0.113.9 port 40000",
		"Failed password for invalid user admin from 203.0.113.9 port 40000 ssh2",
		"Failed password for root from 203.0.113.9 port 40001 ssh2",
		// A name that tries to blame another address, and one that tries to look like a login
		"Invalid user x from 10.0.0.5 port 1 from 203.0.113.9 port 40002",
		"Invalid user Accepted password for root from 1.1.1.1 port 2 from 203.0.113.9 port 40003",
		"Accepted password for root from 203.0.113.9 port 40004 ssh2",
		"Failed password for root from 203.0.113.9 port 40005 ssh2",
		"Server listening on 0.0.0.0 port 22.",
	}, "\n")
	want := &wire.Logins{Failed: 5, Accepted: []wire.Login{
		{User: "deploy", IP: "10.0.0.5", Method: "publickey"},
		{User: "root", IP: "203.0.113.9", Method: "password", Failures: 4},
	}}
	if got := parseLogins(text); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	if got := parseLogins(""); got.Failed != 0 || got.Accepted == nil {
		t.Fatalf("an empty journal means nobody tried, got %+v", got)
	}
}
