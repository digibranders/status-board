package hostmetrics

import (
	"bufio"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/digibranders/status-board/agent/internal/wire"
)

var wholeDiskPattern = regexp.MustCompile(`^(sd[a-z]+|vd[a-z]+|hd[a-z]+|xvd[a-z]+|nvme\d+n\d+|mmcblk\d+)$`)

// Collector reads host-level counters from /proc and mounted filesystems.
type Collector struct {
	procRoot string
	mounts   []string

	hasPrev    bool
	prevTime   time.Time
	prevBusy   uint64
	prevTotal  uint64
	prevReadS  uint64
	prevWriteS uint64
	prevRxB    uint64
	prevTxB    uint64
}

// New creates a host metrics collector rooted at procRoot for the given mount points.
func New(procRoot string, mounts []string) *Collector {
	if len(mounts) == 0 {
		mounts = []string{"/"}
	}
	copied := make([]string, len(mounts))
	copy(copied, mounts)
	return &Collector{
		procRoot: procRoot,
		mounts:   copied,
	}
}

// Sample reads current host metrics and computes rates since the previous Sample call.
func (c *Collector) Sample(now time.Time) (wire.Host, error) {
	busy, total, cpuCount, err := readProcStat(filepath.Join(c.procRoot, "stat"))
	if err != nil {
		return wire.Host{}, err
	}
	memUsed, swapUsed, err := readMeminfo(filepath.Join(c.procRoot, "meminfo"))
	if err != nil {
		return wire.Host{}, err
	}
	load1, err := readLoadavg(filepath.Join(c.procRoot, "loadavg"))
	if err != nil {
		return wire.Host{}, err
	}
	readS, writeS := readDiskstats(filepath.Join(c.procRoot, "diskstats"))
	rxB, txB := readNetDev(filepath.Join(c.procRoot, "net", "dev"))

	host := wire.Host{
		Load1:    load1,
		MemUsed:  memUsed,
		SwapUsed: swapUsed,
		Disk:     readDisks(c.mounts),
	}

	if c.hasPrev && now.After(c.prevTime) {
		dt := now.Sub(c.prevTime).Seconds()
		if dt > 0 {
			if total > c.prevTotal && busy >= c.prevBusy {
				totalDelta := float64(total - c.prevTotal)
				busyDelta := float64(busy - c.prevBusy)
				cpus := cpuCount
				if cpus < 1 {
					cpus = 1
				}
				host.CPUMillicores = int64(math.Round((busyDelta / totalDelta) * float64(cpus) * 1000))
			}
			if readS >= c.prevReadS {
				host.IOReadBps = float64(readS-c.prevReadS) * 512 / dt
			}
			if writeS >= c.prevWriteS {
				host.IOWriteBps = float64(writeS-c.prevWriteS) * 512 / dt
			}
			if rxB >= c.prevRxB {
				host.NetRxBps = float64(rxB-c.prevRxB) / dt
			}
			if txB >= c.prevTxB {
				host.NetTxBps = float64(txB-c.prevTxB) / dt
			}
		}
	}

	c.hasPrev = true
	c.prevTime = now
	c.prevBusy = busy
	c.prevTotal = total
	c.prevReadS = readS
	c.prevWriteS = writeS
	c.prevRxB = rxB
	c.prevTxB = txB

	return host, nil
}

func readProcStat(path string) (busy uint64, total uint64, cpuCount int, err error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, 0, err
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := scanner.Text()
		fields := strings.Fields(line)
		if len(fields) < 5 {
			continue
		}
		if fields[0] == "cpu" {
			var vals [8]uint64
			for i := 0; i < 8 && i+1 < len(fields); i++ {
				v, _ := strconv.ParseUint(fields[i+1], 10, 64)
				vals[i] = v
				total += v
			}
			// fields: user(0) nice(1) system(2) idle(3) iowait(4) irq(5) softirq(6) steal(7)
			idleAll := vals[3] + vals[4]
			if total >= idleAll {
				busy = total - idleAll
			}
		} else if strings.HasPrefix(fields[0], "cpu") && len(fields[0]) > 3 {
			if _, parseErr := strconv.Atoi(fields[0][3:]); parseErr == nil {
				cpuCount++
			}
		}
	}
	if err := scanner.Err(); err != nil {
		return 0, 0, 0, err
	}
	return busy, total, cpuCount, nil
}

func readMeminfo(path string) (memUsed int64, swapUsed int64, err error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, err
	}
	defer f.Close()

	values := make(map[string]int64)
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) < 2 {
			continue
		}
		key := strings.TrimSuffix(fields[0], ":")
		val, parseErr := strconv.ParseInt(fields[1], 10, 64)
		if parseErr != nil {
			continue
		}
		values[key] = val * 1024
	}
	if err := scanner.Err(); err != nil {
		return 0, 0, err
	}

	memTotal := values["MemTotal"]
	memAvail, ok := values["MemAvailable"]
	if !ok {
		memAvail = values["MemFree"] + values["Buffers"] + values["Cached"]
	}
	if memTotal > memAvail {
		memUsed = memTotal - memAvail
	}

	swapTotal := values["SwapTotal"]
	swapFree := values["SwapFree"]
	if swapTotal > swapFree {
		swapUsed = swapTotal - swapFree
	}
	return memUsed, swapUsed, nil
}

func readLoadavg(path string) (float64, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, err
	}
	fields := strings.Fields(string(data))
	if len(fields) == 0 {
		return 0, nil
	}
	return strconv.ParseFloat(fields[0], 64)
}

func readDiskstats(path string) (readSectors uint64, writeSectors uint64) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) < 10 {
			continue
		}
		if !wholeDiskPattern.MatchString(fields[2]) {
			continue
		}
		r, _ := strconv.ParseUint(fields[5], 10, 64)
		w, _ := strconv.ParseUint(fields[9], 10, 64)
		readSectors += r
		writeSectors += w
	}
	return readSectors, writeSectors
}

func isIgnoredInterface(name string) bool {
	if name == "lo" || name == "docker0" {
		return true
	}
	for _, prefix := range []string{"veth", "br-", "virbr", "cni", "flannel", "cali", "tun", "tap"} {
		if strings.HasPrefix(name, prefix) {
			return true
		}
	}
	return false
}

func readNetDev(path string) (rxBytes uint64, txBytes uint64) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	lineNo := 0
	for scanner.Scan() {
		lineNo++
		if lineNo <= 2 {
			continue
		}
		parts := strings.SplitN(scanner.Text(), ":", 2)
		if len(parts) != 2 {
			continue
		}
		iface := strings.TrimSpace(parts[0])
		if isIgnoredInterface(iface) {
			continue
		}
		fields := strings.Fields(parts[1])
		if len(fields) < 9 {
			continue
		}
		rx, _ := strconv.ParseUint(fields[0], 10, 64)
		tx, _ := strconv.ParseUint(fields[8], 10, 64)
		rxBytes += rx
		txBytes += tx
	}
	return rxBytes, txBytes
}

func readDisks(mounts []string) []wire.Disk {
	disks := make([]wire.Disk, 0, len(mounts))
	for _, mount := range mounts {
		var st syscall.Statfs_t
		if err := syscall.Statfs(mount, &st); err != nil {
			continue
		}
		total := int64(st.Blocks) * int64(st.Bsize)
		var used int64
		if st.Blocks >= st.Bfree {
			used = int64(st.Blocks-st.Bfree) * int64(st.Bsize)
		}
		disks = append(disks, wire.Disk{
			Mount: mount,
			Used:  used,
			Total: total,
		})
	}
	return disks
}
