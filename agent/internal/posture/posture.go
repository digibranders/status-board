// Package posture reads facts about the safety of the host that need no extra rights.
package posture

import (
	"bufio"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

const maxPorts = 200

var (
	updatesPattern  = regexp.MustCompile(`(?m)^(\d+) updates? can be (?:applied|installed) immediately`)
	securityPattern = regexp.MustCompile(`(?m)^(\d+) of these updates (?:is a|are) (?:standard )?security updates?`)
)

// Updates reads the summary that Ubuntu and Debian keep for the login message.
// Both results are nil when the host has no such file.
func Updates(path string) (all *int, security *int) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, nil
	}
	return match(updatesPattern, data), match(securityPattern, data)
}

func match(pattern *regexp.Regexp, data []byte) *int {
	n := 0
	if m := pattern.FindSubmatch(data); m != nil {
		n, _ = strconv.Atoi(string(m[1]))
	}
	return &n
}

// OpenPorts lists the TCP ports that listen on an address other than this machine itself.
// It returns nil when the tables cannot be read, which is not the same as no open port.
func OpenPorts(procRoot string) []int {
	seen := map[int]bool{}
	read := false
	for _, name := range []string{"/net/tcp", "/net/tcp6"} {
		f, err := os.Open(procRoot + name)
		if err != nil {
			continue
		}
		read = true
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			fields := strings.Fields(scanner.Text())
			// State 0A is LISTEN
			if len(fields) < 4 || fields[3] != "0A" {
				continue
			}
			addr, rawPort, ok := strings.Cut(fields[1], ":")
			if !ok || isLoopback(addr) {
				continue
			}
			if port, err := strconv.ParseInt(rawPort, 16, 32); err == nil {
				seen[int(port)] = true
			}
		}
		f.Close()
	}
	if !read {
		return nil
	}
	ports := make([]int, 0, len(seen))
	for port := range seen {
		ports = append(ports, port)
	}
	sort.Ints(ports)
	if len(ports) > maxPorts {
		ports = ports[:maxPorts]
	}
	return ports
}

// isLoopback reads the hex form of the kernel, which stores each 32-bit word in host (little endian) order.
func isLoopback(addr string) bool {
	switch len(addr) {
	case 8:
		return strings.HasSuffix(addr, "7F")
	case 32:
		return addr == "00000000000000000000000001000000" ||
			(strings.HasPrefix(addr, "0000000000000000FFFF0000") && strings.HasSuffix(addr, "7F"))
	}
	return false
}
