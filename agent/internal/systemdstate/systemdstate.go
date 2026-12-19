package systemdstate

import (
	"context"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

// State captures the runtime status and restart count of a systemd service unit.
type State struct {
	Active   string
	Restarts int
}

// Parse parses blank-line-separated blocks produced by systemctl show.
func Parse(out string) map[string]State {
	result := make(map[string]State)
	blocks := strings.Split(strings.TrimSpace(out), "\n\n")
	for _, block := range blocks {
		block = strings.TrimSpace(block)
		if block == "" {
			continue
		}
		var id, activeState string
		var restarts int
		for _, line := range strings.Split(block, "\n") {
			line = strings.TrimSpace(line)
			if line == "" {
				continue
			}
			k, v, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			switch k {
			case "Id":
				id = v
			case "ActiveState":
				activeState = v
			case "NRestarts":
				n, err := strconv.Atoi(v)
				if err == nil && n >= 0 {
					restarts = n
				}
			}
		}
		if id == "" {
			continue
		}
		result[id] = State{
			Active:   mapActiveState(activeState),
			Restarts: restarts,
		}
	}
	return result
}

func mapActiveState(s string) string {
	switch s {
	case "active", "reloading", "activating":
		return "running"
	case "failed":
		return "failed"
	default:
		return "stopped"
	}
}

// Read queries systemd for all service states and restart counts with a 5-second timeout.
func Read(ctx context.Context) (map[string]State, error) {
	runCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	cmd := exec.CommandContext(
		runCtx,
		"systemctl",
		"show",
		"--type=service",
		"--property=Id,ActiveState,NRestarts",
		"--no-pager",
	)
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}
	return Parse(string(out)), nil
}
