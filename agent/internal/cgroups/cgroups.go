package cgroups

import (
	"bufio"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/digibranders/status-board/agent/internal/wire"
)

const maxWorkloads = 256

type counters struct {
	cpuUsec uint64
	ioRead  uint64
	ioWrite uint64
}

// Collector reads cgroup v2 workload resource usage from system.slice.
type Collector struct {
	cgroupRoot string
	procRoot   string
	passwdPath string

	hasPrev  bool
	prevTime time.Time
	prev     map[string]counters
}

// New creates a cgroup v2 workload collector.
func New(cgroupRoot, procRoot string) *Collector {
	return &Collector{
		cgroupRoot: cgroupRoot,
		procRoot:   procRoot,
		passwdPath: "/etc/passwd",
		prev:       make(map[string]counters),
	}
}

// SetPasswdPath overrides the passwd file path used to map UIDs to usernames.
func (c *Collector) SetPasswdPath(path string) {
	c.passwdPath = path
}

// Sample reads current workload cgroups and computes rates from the previous Sample call.
func (c *Collector) Sample(now time.Time) ([]wire.Workload, error) {
	sysSlice := filepath.Join(c.cgroupRoot, "system.slice")
	if _, err := os.Stat(sysSlice); err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}

	users := readPasswd(c.passwdPath)
	nextPrev := make(map[string]counters)
	var workloads []wire.Workload

	var dt float64
	if c.hasPrev && now.After(c.prevTime) {
		dt = now.Sub(c.prevTime).Seconds()
	}

	err := filepath.WalkDir(sysSlice, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		if !d.IsDir() {
			return nil
		}
		name := d.Name()
		if name == "init.scope" || (strings.HasPrefix(name, "session-") && strings.HasSuffix(name, ".scope")) {
			return filepath.SkipDir
		}

		kind, wName, ok := classifyCgroup(name)
		if ok {
			w, cur := c.readWorkload(path, kind, wName, users, dt)
			nextPrev[path] = cur
			workloads = append(workloads, w)
			return filepath.SkipDir
		}

		if strings.HasSuffix(name, ".slice") {
			return nil
		}
		return filepath.SkipDir
	})
	if err != nil {
		return nil, err
	}

	sort.Slice(workloads, func(i, j int) bool {
		if workloads[i].MemBytes != workloads[j].MemBytes {
			return workloads[i].MemBytes > workloads[j].MemBytes
		}
		if workloads[i].Kind != workloads[j].Kind {
			return workloads[i].Kind < workloads[j].Kind
		}
		return workloads[i].Name < workloads[j].Name
	})
	if len(workloads) > maxWorkloads {
		workloads = workloads[:maxWorkloads]
	}

	c.hasPrev = true
	c.prevTime = now
	c.prev = nextPrev

	return workloads, nil
}

func (c *Collector) readWorkload(dir, kind, name string, users map[string]string, dt float64) (wire.Workload, counters) {
	cpuUsec := readCPUUsec(filepath.Join(dir, "cpu.stat"))
	memBytes := readInt64File(filepath.Join(dir, "memory.current"))
	oomKills := readOOMKills(filepath.Join(dir, "memory.events"))
	ioRead, ioWrite := readIOStat(filepath.Join(dir, "io.stat"))
	user := c.readFirstProcUser(filepath.Join(dir, "cgroup.procs"), users)

	cur := counters{
		cpuUsec: cpuUsec,
		ioRead:  ioRead,
		ioWrite: ioWrite,
	}

	var cpuMillicores int64
	var ioReadBps, ioWriteBps float64
	if dt > 0 {
		if prev, ok := c.prev[dir]; ok {
			if cpuUsec >= prev.cpuUsec {
				deltaUsec := float64(cpuUsec - prev.cpuUsec)
				cpuMillicores = int64(math.Round(deltaUsec / (dt * 1000)))
			}
			if ioRead >= prev.ioRead {
				ioReadBps = float64(ioRead-prev.ioRead) / dt
			}
			if ioWrite >= prev.ioWrite {
				ioWriteBps = float64(ioWrite-prev.ioWrite) / dt
			}
		}
	}

	labels := map[string]string{}
	if kind == "systemd" {
		labels["unit"] = name
	}

	return wire.Workload{
		Kind:          kind,
		Name:          name,
		User:          user,
		Labels:        labels,
		State:         "running",
		Restarts:      0,
		OOMKills:      oomKills,
		CPUMillicores: cpuMillicores,
		MemBytes:      memBytes,
		IOReadBps:     ioReadBps,
		IOWriteBps:    ioWriteBps,
		NetRxBps:      nil,
		NetTxBps:      nil,
	}, cur
}

func classifyCgroup(dirName string) (kind string, name string, ok bool) {
	if strings.HasPrefix(dirName, "docker-") && strings.HasSuffix(dirName, ".scope") {
		id := strings.TrimSuffix(strings.TrimPrefix(dirName, "docker-"), ".scope")
		return "docker", shortID(id), true
	}
	if strings.HasPrefix(dirName, "libpod-") && strings.HasSuffix(dirName, ".scope") {
		if strings.HasPrefix(dirName, "libpod-conmon-") {
			return "", "", false
		}
		id := strings.TrimSuffix(strings.TrimPrefix(dirName, "libpod-"), ".scope")
		return "podman", shortID(id), true
	}
	if strings.HasPrefix(dirName, "podman-") && strings.HasSuffix(dirName, ".scope") {
		id := strings.TrimSuffix(strings.TrimPrefix(dirName, "podman-"), ".scope")
		return "podman", shortID(id), true
	}
	if strings.HasSuffix(dirName, ".service") {
		return "systemd", unescapeSystemd(dirName), true
	}
	return "", "", false
}

func shortID(id string) string {
	if len(id) > 12 {
		return id[:12]
	}
	return id
}

func unescapeSystemd(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+3 < len(s) && s[i+1] == 'x' {
			if val, err := strconv.ParseUint(s[i+2:i+4], 16, 8); err == nil {
				b.WriteByte(byte(val))
				i += 3
				continue
			}
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

func readCPUUsec(path string) uint64 {
	f, err := os.Open(path)
	if err != nil {
		return 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) >= 2 && fields[0] == "usage_usec" {
			v, _ := strconv.ParseUint(fields[1], 10, 64)
			return v
		}
	}
	return 0
}

func readInt64File(path string) int64 {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	v, err := strconv.ParseInt(strings.TrimSpace(string(data)), 10, 64)
	if err != nil || v < 0 {
		return 0
	}
	return v
}

func readOOMKills(path string) int {
	f, err := os.Open(path)
	if err != nil {
		return 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) >= 2 && fields[0] == "oom_kill" {
			v, _ := strconv.Atoi(fields[1])
			return v
		}
	}
	return 0
}

func readIOStat(path string) (rbytes uint64, wbytes uint64) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		for _, tok := range strings.Fields(scanner.Text()) {
			if strings.HasPrefix(tok, "rbytes=") {
				v, _ := strconv.ParseUint(strings.TrimPrefix(tok, "rbytes="), 10, 64)
				rbytes += v
			} else if strings.HasPrefix(tok, "wbytes=") {
				v, _ := strconv.ParseUint(strings.TrimPrefix(tok, "wbytes="), 10, 64)
				wbytes += v
			}
		}
	}
	return rbytes, wbytes
}

func readPasswd(path string) map[string]string {
	users := make(map[string]string)
	f, err := os.Open(path)
	if err != nil {
		return users
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		parts := strings.Split(scanner.Text(), ":")
		if len(parts) >= 3 && parts[0] != "" && parts[2] != "" {
			users[parts[2]] = parts[0]
		}
	}
	return users
}

func (c *Collector) readFirstProcUser(procsPath string, users map[string]string) string {
	f, err := os.Open(procsPath)
	if err != nil {
		return ""
	}
	defer f.Close()

	var pid string
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line != "" {
			pid = line
			break
		}
	}
	if pid == "" {
		return ""
	}

	sf, err := os.Open(filepath.Join(c.procRoot, pid, "status"))
	if err != nil {
		return ""
	}
	defer sf.Close()

	s := bufio.NewScanner(sf)
	for s.Scan() {
		fields := strings.Fields(s.Text())
		if len(fields) >= 2 && fields[0] == "Uid:" {
			uid := fields[1]
			if name, ok := users[uid]; ok {
				return name
			}
			return uid
		}
	}
	return ""
}
