package posture

import (
	"context"
	"os/exec"
	"regexp"
	"strings"
	"time"

	"github.com/digibranders/statusboard/agent/internal/wire"
)

const maxLogins = 50

// The name of a user comes from whoever tries to sign in, so every pattern starts at the first word that sshd itself
// writes, and the address is the last one on the line.
var (
	acceptedPattern = regexp.MustCompile(`^Accepted (\S+) for (\S+) from (\S+) port \d+`)
	failedPattern   = regexp.MustCompile(`^(?:Failed password for (?:.*)|Invalid user .*) from (\S+) port \d+(?: ssh2)?$`)
)

// Logins sums up who signed in over SSH in the last 24 hours. It needs the systemd-journal group, and returns nil when
// the journal cannot be read, which is not the same as nobody.
func Logins(ctx context.Context) *wire.Logins {
	runCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	// shortcut: the last 5000 lines, so a server under heavy attack counts less than a day; raise it if that matters
	out, err := exec.CommandContext(runCtx, "journalctl", "_COMM=sshd", "_COMM=sshd-session", "--since=-24h", "--lines=5000", "--output=cat", "--no-pager", "--quiet").Output()
	if err != nil {
		return nil
	}
	return parseLogins(string(out))
}

func parseLogins(text string) *wire.Logins {
	result := &wire.Logins{Accepted: []wire.Login{}}
	failures := map[string]int{}
	known := map[wire.Login]bool{}
	for _, line := range strings.Split(text, "\n") {
		if m := acceptedPattern.FindStringSubmatch(line); m != nil {
			// Only failures from before the login say that a password was guessed
			key := wire.Login{User: m[2], IP: m[3], Method: m[1]}
			if known[key] || len(result.Accepted) >= maxLogins {
				continue
			}
			known[key] = true
			key.Failures = failures[m[3]]
			result.Accepted = append(result.Accepted, key)
			continue
		}
		// sshd writes a second line for the password of a user that does not exist
		if strings.HasPrefix(line, "Failed password for invalid user ") {
			continue
		}
		if m := failedPattern.FindStringSubmatch(line); m != nil {
			failures[m[1]]++
			result.Failed++
		}
	}
	return result
}
