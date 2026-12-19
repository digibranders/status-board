package wire

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestPayloadRoundTrip(t *testing.T) {
	in := Payload{
		V:            1,
		AgentVersion: "0.1.0",
		SentAt:       1766130000,
		Facts: &Facts{
			Hostname:       "vps-1",
			OS:             "Ubuntu 24.04 LTS",
			Kernel:         "6.8.0-45-generic",
			Arch:           "amd64",
			CPUCount:       4,
			MemTotal:       16 * 1024 * 1024 * 1024,
			UptimeS:        86400,
			RebootRequired: false,
		},
		Samples: []Sample{
			{
				TS: 1766129970,
				Host: Host{
					CPUMillicores: 500,
					Load1:         0.42,
					MemUsed:       4 * 1024 * 1024 * 1024,
					SwapUsed:      0,
					Disk: []Disk{
						{Mount: "/", Used: 20 * 1024 * 1024 * 1024, Total: 100 * 1024 * 1024 * 1024},
					},
					IOReadBps:  1024,
					IOWriteBps: 2048,
					NetRxBps:   4096,
					NetTxBps:   8192,
				},
				Workloads: []Workload{
					{
						Kind:          "systemd",
						Name:          "fynix-api.service",
						User:          "fynix",
						Labels:        map[string]string{"unit": "fynix-api.service"},
						State:         "running",
						Restarts:      1,
						OOMKills:      0,
						CPUMillicores: 250,
						MemBytes:      256 * 1024 * 1024,
						IOReadBps:     512,
						IOWriteBps:    256,
						NetRxBps:      nil,
						NetTxBps:      nil,
					},
				},
			},
		},
		Software: []Software{
			{Name: "nginx", Version: "1.24.0", Source: "binary"},
		},
	}

	raw, err := json.Marshal(in)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	s := string(raw)
	if !strings.Contains(s, `"net_rx_bps":null`) {
		t.Fatalf("expected net_rx_bps null in JSON, got %s", s)
	}
	if !strings.Contains(s, `"v":1`) {
		t.Fatalf("expected v:1 in JSON, got %s", s)
	}

	var out Payload
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if !reflect.DeepEqual(in, out) {
		t.Fatalf("round-trip mismatch:\nwant: %#v\ngot:  %#v", in, out)
	}
}
