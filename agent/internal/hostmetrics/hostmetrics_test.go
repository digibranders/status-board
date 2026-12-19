package hostmetrics

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func copyProcTree(t *testing.T, dst string) {
	t.Helper()
	src := filepath.Join("testdata", "proc")
	err := filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		target := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		return os.WriteFile(target, data, 0o644)
	})
	if err != nil {
		t.Fatalf("copyProcTree: %v", err)
	}
}

func TestSampleComputesCPUFromTwoReadings(t *testing.T) {
	dir := t.TempDir()
	copyProcTree(t, dir)

	c := New(dir, []string{"/"})
	t0 := time.Unix(1700000000, 0)
	first, err := c.Sample(t0)
	if err != nil {
		t.Fatalf("first sample: %v", err)
	}
	if first.CPUMillicores != 0 {
		t.Fatalf("expected 0 cpu on first sample, got %d", first.CPUMillicores)
	}

	// Add 600 busy jiffies (400 user + 200 system) and 600 idle jiffies across 4 CPUs.
	// 600 / 1200 * 4 * 1000 = 2000 millicores.
	stat2 := `cpu  1400 0 700 5600 0 0 0 0 0 0
cpu0 350 0 175 1400 0 0 0 0 0 0
cpu1 350 0 175 1400 0 0 0 0 0 0
cpu2 350 0 175 1400 0 0 0 0 0 0
cpu3 350 0 175 1400 0 0 0 0 0 0
`
	if err := os.WriteFile(filepath.Join(dir, "stat"), []byte(stat2), 0o644); err != nil {
		t.Fatalf("write stat2: %v", err)
	}

	second, err := c.Sample(t0.Add(30 * time.Second))
	if err != nil {
		t.Fatalf("second sample: %v", err)
	}
	if second.CPUMillicores != 2000 {
		t.Fatalf("expected cpu_millicores 2000, got %d", second.CPUMillicores)
	}
}

func TestSampleParsesMemoryAndLoad(t *testing.T) {
	dir := t.TempDir()
	copyProcTree(t, dir)

	c := New(dir, []string{"/"})
	h, err := c.Sample(time.Unix(1700000000, 0))
	if err != nil {
		t.Fatalf("sample: %v", err)
	}

	wantMem := int64(16384000-12288000) * 1024
	if h.MemUsed != wantMem {
		t.Fatalf("want mem_used %d, got %d", wantMem, h.MemUsed)
	}
	wantSwap := int64(2097152-1572864) * 1024
	if h.SwapUsed != wantSwap {
		t.Fatalf("want swap_used %d, got %d", wantSwap, h.SwapUsed)
	}
	if h.Load1 != 0.42 {
		t.Fatalf("want load1 0.42, got %v", h.Load1)
	}
	if len(h.Disk) == 0 || h.Disk[0].Total <= 0 {
		t.Fatalf("expected disk stats for /, got %+v", h.Disk)
	}
}

func TestSampleNetworkIgnoresLoopbackAndVirtual(t *testing.T) {
	dir := t.TempDir()
	copyProcTree(t, dir)

	c := New(dir, []string{"/"})
	t0 := time.Unix(1700000000, 0)
	if _, err := c.Sample(t0); err != nil {
		t.Fatalf("first sample: %v", err)
	}

	// Increase lo, docker0, veth1a2b hugely, and eth0 by 3000 rx / 6000 tx over 30s -> 100 / 200 bps.
	net2 := `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 9999999    1000    0    0    0     0          0         0  9999999    1000    0    0    0     0       0          0
docker0: 9999999     500    0    0    0     0          0         0  9999999     500    0    0    0     0       0          0
veth1a2b: 9999999     250    0    0    0     0          0         0  9999999     250    0    0    0     0       0          0
  eth0: 1003000    1000    0    0    0     0          0         0  2006000    2000    0    0    0     0       0          0
`
	if err := os.WriteFile(filepath.Join(dir, "net", "dev"), []byte(net2), 0o644); err != nil {
		t.Fatalf("write net2: %v", err)
	}

	h, err := c.Sample(t0.Add(30 * time.Second))
	if err != nil {
		t.Fatalf("second sample: %v", err)
	}
	if h.NetRxBps != 100 || h.NetTxBps != 200 {
		t.Fatalf("want net 100/200, got %v/%v", h.NetRxBps, h.NetTxBps)
	}
}

func TestCounterResetGivesZeroNotNegative(t *testing.T) {
	dir := t.TempDir()
	copyProcTree(t, dir)

	c := New(dir, []string{"/"})
	t0 := time.Unix(1700000000, 0)
	if _, err := c.Sample(t0); err != nil {
		t.Fatalf("first sample: %v", err)
	}

	// Lower all counters to simulate counter reset.
	if err := os.WriteFile(filepath.Join(dir, "stat"), []byte("cpu 10 0 5 50 0 0 0 0 0 0\ncpu0 10 0 5 50 0 0 0 0 0 0\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "diskstats"), []byte(" 252 0 vda 1 0 10 1 1 0 20 1 0 1 2\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	netReset := `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
  eth0: 100 1 0 0 0 0 0 0 200 1 0 0 0 0 0 0
`
	if err := os.WriteFile(filepath.Join(dir, "net", "dev"), []byte(netReset), 0o644); err != nil {
		t.Fatal(err)
	}

	h, err := c.Sample(t0.Add(30 * time.Second))
	if err != nil {
		t.Fatalf("second sample: %v", err)
	}
	if h.CPUMillicores < 0 || h.IOReadBps < 0 || h.IOWriteBps < 0 || h.NetRxBps < 0 || h.NetTxBps < 0 {
		t.Fatalf("expected non-negative rates on reset, got %+v", h)
	}
	if h.CPUMillicores != 0 || h.IOReadBps != 0 || h.IOWriteBps != 0 || h.NetRxBps != 0 || h.NetTxBps != 0 {
		t.Fatalf("expected zero rates on reset, got %+v", h)
	}
}
