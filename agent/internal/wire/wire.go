package wire

// Payload is the v1 batch sent by the agent to Statusboard.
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
	SwapTotal      int64  `json:"swap_total"`
	// Nil when the host does not say
	Updates         *int  `json:"updates,omitempty"`
	SecurityUpdates *int  `json:"security_updates,omitempty"`
	OpenPorts       []int `json:"open_ports"`
	// Nil when the agent may not read the journal
	Logins *Logins `json:"logins,omitempty"`
}

// Logins sums up the SSH sign-ins of the last 24 hours.
type Logins struct {
	Failed   int     `json:"failed"`
	Accepted []Login `json:"accepted"`
}

// Login is one user, address and method that got in, with the failed tries from that address before it.
type Login struct {
	User     string `json:"user"`
	IP       string `json:"ip"`
	Method   string `json:"method"`
	Failures int    `json:"failures"`
}

// Sample holds one interval reading of host and workload metrics.
type Sample struct {
	TS        int64      `json:"ts"`
	Host      Host       `json:"host"`
	Workloads []Workload `json:"workloads"`
	Logs      []Log      `json:"logs,omitempty"`
}

// Log holds the last lines of a unit that just failed, without secrets.
type Log struct {
	Unit  string   `json:"unit"`
	Lines []string `json:"lines"`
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
