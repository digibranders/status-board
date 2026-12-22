package software

import (
	"bufio"
	"context"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/digibranders/statusboard/agent/internal/posture"
	"github.com/digibranders/statusboard/agent/internal/wire"
)

// Probe defines an allowlisted binary and its version-check arguments.
type Probe struct {
	Name string
	Bin  string
	Args []string
}

// Allowlist is the fixed set of binaries inspected for version inventory.
var Allowlist = []Probe{
	{Name: "nginx", Bin: "nginx", Args: []string{"-v"}},
	{Name: "postgres", Bin: "postgres", Args: []string{"--version"}},
	{Name: "psql", Bin: "psql", Args: []string{"--version"}},
	{Name: "docker", Bin: "docker", Args: []string{"--version"}},
	{Name: "containerd", Bin: "containerd", Args: []string{"--version"}},
	{Name: "node", Bin: "node", Args: []string{"--version"}},
	{Name: "python3", Bin: "python3", Args: []string{"--version"}},
	{Name: "sshd", Bin: "sshd", Args: []string{"-V"}},
	{Name: "openssl", Bin: "openssl", Args: []string{"version"}},
}

var versionPattern = regexp.MustCompile(`(?:^|[^0-9.])v?(\d+\.\d+(?:\.\d+)?(?:p\d+|[a-z])?)`)

// ParseVersion extracts the first version-looking token from command output.
func ParseVersion(_ string, output string) string {
	m := versionPattern.FindStringSubmatch(output)
	if len(m) < 2 {
		return ""
	}
	return m[1]
}

// Collect probes allowlisted binaries, merges Docker image entries, and reads host facts.
func Collect(ctx context.Context, docker []wire.Software) ([]wire.Software, wire.Facts) {
	return CollectWithProc(ctx, docker, "/proc")
}

// CollectWithProc is like Collect but allows overriding procRoot for host facts.
func CollectWithProc(ctx context.Context, docker []wire.Software, procRoot string) ([]wire.Software, wire.Facts) {
	var list []wire.Software
	for _, p := range Allowlist {
		binName := p.Bin
		if binName == "" {
			binName = p.Name
		}
		path, err := lookUpBinary(binName)
		if err != nil {
			continue
		}
		runCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		out, err := exec.CommandContext(runCtx, path, p.Args...).CombinedOutput()
		cancel()
		// sshd -V and nginx -v may exit non-zero or zero while printing version to stderr.
		ver := ParseVersion(p.Name, string(out))
		if ver == "" && err != nil {
			continue
		}
		if ver != "" {
			list = append(list, wire.Software{
				Name:    p.Name,
				Version: ver,
				Source:  "binary",
			})
		}
	}
	list = append(list, docker...)

	facts := readFacts(
		"/etc/os-release",
		procRoot+"/sys/kernel/osrelease",
		"/var/run/reboot-required",
		procRoot+"/meminfo",
		procRoot+"/uptime",
	)
	facts.Updates, facts.SecurityUpdates = posture.Updates("/var/lib/update-notifier/updates-available")
	facts.OpenPorts = posture.OpenPorts(procRoot)
	return list, facts
}

func lookUpBinary(bin string) (string, error) {
	if path, err := exec.LookPath(bin); err == nil {
		return path, nil
	}
	if bin == "sshd" {
		if _, err := os.Stat("/usr/sbin/sshd"); err == nil {
			return "/usr/sbin/sshd", nil
		}
	}
	return "", exec.ErrNotFound
}

func readFacts(osReleasePath, kernelPath, rebootPath, meminfoPath, uptimePath string) wire.Facts {
	hostname, _ := os.Hostname()
	_, rebootErr := os.Stat(rebootPath)

	return wire.Facts{
		Hostname:       hostname,
		OS:             readOSRelease(osReleasePath),
		Kernel:         readTrimmed(kernelPath),
		Arch:           runtime.GOARCH,
		CPUCount:       runtime.NumCPU(),
		MemTotal:       readMeminfo(meminfoPath, "MemTotal:"),
		SwapTotal:      readMeminfo(meminfoPath, "SwapTotal:"),
		UptimeS:        readUptimeSeconds(uptimePath),
		RebootRequired: rebootErr == nil,
	}
}

func readOSRelease(path string) string {
	f, err := os.Open(path)
	if err != nil {
		return ""
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if val, ok := strings.CutPrefix(line, "PRETTY_NAME="); ok {
			return strings.Trim(val, `"'`)
		}
	}
	return ""
}

func readTrimmed(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(data))
}

func readMeminfo(path string, field string) int64 {
	f, err := os.Open(path)
	if err != nil {
		return 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) >= 2 && fields[0] == field {
			kb, err := strconv.ParseInt(fields[1], 10, 64)
			if err == nil && kb > 0 {
				return kb * 1024
			}
		}
	}
	return 0
}

func readUptimeSeconds(path string) int64 {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	fields := strings.Fields(string(data))
	if len(fields) == 0 {
		return 0
	}
	f, err := strconv.ParseFloat(fields[0], 64)
	if err != nil || f < 0 {
		return 0
	}
	return int64(f)
}
