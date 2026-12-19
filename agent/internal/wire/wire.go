package wire

// Payload is the v1 batch sent by the agent to Status Board.
type Payload struct {
	V            int        `json:"v"`
	AgentVersion string     `json:"agent_version"`
	SentAt       int64      `json:"sent_at"`
	Facts        *Facts     `json:"facts,omitempty"`
	Samples      []Sample   `json:"samples"`
	Software     []Software `json:"software,omitempty"`
}

// Facts describes static or slowly changing host metadata.
type Facts struct {
	Hostname       string `json:"hostname"`
	OS             string `json:"os"`
	Kernel         string `json:"kernel"`
	Arch           string `json:"arch"`
	CPUCount       int    `json:"cpu_count"`
	MemTotal       int64  `json:"mem_total"`
	UptimeS        int64  `json:"uptime_s"`
	RebootRequired bool   `json:"reboot_required"`
}

// Sample holds one interval reading of host and workload metrics.
type Sample struct {
	TS        int64      `json:"ts"`
	Host      Host       `json:"host"`
	Workloads []Workload `json:"workloads"`
}

// Host holds host-level resource usage and throughput rates.
type Host struct {
	CPUMillicores int64   `json:"cpu_millicores"`
	Load1         float64 `json:"load1"`
	MemUsed       int64   `json:"mem_used"`
	SwapUsed      int64   `json:"swap_used"`
	Disk          []Disk  `json:"disk"`
	IOReadBps     float64 `json:"io_read_bps"`
	IOWriteBps    float64 `json:"io_write_bps"`
	NetRxBps      float64 `json:"net_rx_bps"`
	NetTxBps      float64 `json:"net_tx_bps"`
}

// Disk describes capacity and usage for a mounted filesystem.
type Disk struct {
	Mount string `json:"mount"`
	Used  int64  `json:"used"`
	Total int64  `json:"total"`
}

// Workload represents one systemd unit, container, or process group.
type Workload struct {
	Kind          string            `json:"kind"`
	Name          string            `json:"name"`
	User          string            `json:"user"`
	Labels        map[string]string `json:"labels"`
	State         string            `json:"state"`
	Restarts      int               `json:"restarts"`
	OOMKills      int               `json:"oom_kills"`
	Job           bool              `json:"job,omitempty"`
	CPUMillicores int64             `json:"cpu_millicores"`
	MemBytes      int64             `json:"mem_bytes"`
	IOReadBps     float64           `json:"io_read_bps"`
	IOWriteBps    float64           `json:"io_write_bps"`
	NetRxBps      *float64          `json:"net_rx_bps"`
	NetTxBps      *float64          `json:"net_tx_bps"`
}

// Software describes an installed runtime, service, or container image.
type Software struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	Source  string `json:"source"`
}
