package main

import (
	"context"
	_ "embed"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/digibranders/statusboard/agent/internal/cgroups"
	"github.com/digibranders/statusboard/agent/internal/docker"
	"github.com/digibranders/statusboard/agent/internal/hostmetrics"
	"github.com/digibranders/statusboard/agent/internal/logtail"
	"github.com/digibranders/statusboard/agent/internal/posture"
	"github.com/digibranders/statusboard/agent/internal/push"
	"github.com/digibranders/statusboard/agent/internal/software"
	"github.com/digibranders/statusboard/agent/internal/spool"
	"github.com/digibranders/statusboard/agent/internal/systemdstate"
	"github.com/digibranders/statusboard/agent/internal/wire"
)

//go:embed VERSION
var versionText string

const (
	defaultInterval  = 30 * time.Second
	defaultSpoolDir  = "/var/lib/statusboard-agent"
	spoolCapacity    = 120
	inventoryRefresh = 10 * time.Minute
)

// Config holds runtime parameters for the agent loop.
type Config struct {
	URL          string
	Token        string
	Interval     time.Duration
	DockerSocket string
	SpoolDir     string
	LogTail      bool
	ProcRoot     string
	CgroupRoot   string
	HTTPClient   *http.Client
	Now          func() time.Time
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func main() {
	intervalDefault := defaultInterval
	if raw := strings.TrimSpace(os.Getenv("SB_INTERVAL")); raw != "" {
		if d, err := time.ParseDuration(raw); err == nil && d > 0 {
			intervalDefault = d
		}
	}

	var cfg Config
	flag.StringVar(&cfg.URL, "url", envOr("SB_URL", ""), "Statusboard ingest URL")
	flag.StringVar(&cfg.Token, "token", envOr("SB_TOKEN", ""), "Server ingest token")
	flag.DurationVar(&cfg.Interval, "interval", intervalDefault, "Collection interval")
	flag.StringVar(&cfg.DockerSocket, "docker-socket", envOr("SB_DOCKER_SOCKET", ""), "Optional Docker socket path")
	flag.StringVar(&cfg.SpoolDir, "spool-dir", envOr("SB_SPOOL_DIR", defaultSpoolDir), "Directory for buffered samples")
	flag.BoolVar(&cfg.LogTail, "log-tail", envOr("SB_LOG_TAIL", "on") != "off", "Send the last log lines of a unit when it fails, and a summary of SSH sign-ins")
	flag.Parse()

	if cfg.URL == "" || cfg.Token == "" {
		log.Fatal("both --url/SB_URL and --token/SB_TOKEN are required")
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	if err := run(ctx, cfg); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatalf("agent exited: %v", err)
	}
}

func run(ctx context.Context, cfg Config) error {
	if cfg.Interval <= 0 {
		cfg.Interval = defaultInterval
	}
	if cfg.SpoolDir == "" {
		cfg.SpoolDir = defaultSpoolDir
	}
	if cfg.ProcRoot == "" {
		cfg.ProcRoot = "/proc"
	}
	if cfg.CgroupRoot == "" {
		cfg.CgroupRoot = "/sys/fs/cgroup"
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}

	sp, err := spool.Open(cfg.SpoolDir, spoolCapacity)
	if err != nil {
		return fmt.Errorf("open spool: %w", err)
	}

	hostCol := hostmetrics.New(cfg.ProcRoot, nil)
	cgCol := cgroups.New(cfg.CgroupRoot, cfg.ProcRoot)
	dockerCli := docker.New(cfg.DockerSocket)
	pushCli := push.New(cfg.URL, cfg.Token, cfg.HTTPClient)
	var logs *logtail.Watcher
	if cfg.LogTail {
		logs = &logtail.Watcher{Read: logtail.Journal}
	}
	agentVersion := strings.TrimSpace(versionText)

	var lastInventorySent time.Time
	var loggedUnauthorized bool

	step := func() {
		now := cfg.Now()

		host, err := hostCol.Sample(now)
		if err != nil {
			log.Printf("host sample error: %v", err)
			return
		}
		workloads, err := cgCol.Sample(now)
		if err != nil {
			log.Printf("cgroup sample error: %v", err)
		}

		units, err := systemdstate.Read(ctx)
		if err == nil && len(units) > 0 {
			for i := range workloads {
				if workloads[i].Kind == "systemd" {
					if st, ok := units[workloads[i].Name]; ok {
						workloads[i].State = st.Active
						workloads[i].Restarts = st.Restarts
						workloads[i].Job = st.Job
					}
				}
			}
		}

		if dockerCli != nil {
			if containers, err := dockerCli.Containers(ctx); err == nil && len(containers) > 0 {
				for i := range workloads {
					if workloads[i].Kind == "docker" {
						if info, ok := containers[workloads[i].Name]; ok {
							workloads[i].Name = info.Name
							workloads[i].Restarts = info.Restarts
							if workloads[i].Labels == nil {
								workloads[i].Labels = make(map[string]string, len(info.Labels))
							}
							for k, v := range info.Labels {
								workloads[i].Labels[k] = v
							}
						}
					}
				}
			}
		}

		sample := wire.Sample{
			TS:        now.Unix(),
			Host:      host,
			Workloads: workloads,
		}
		// Without an answer from systemd nothing counts as failed, which would report old failures again later
		if logs != nil && err == nil && len(units) > 0 {
			sample.Logs = logs.Check(ctx, units)
		}
		if err := sp.Add(sample); err != nil {
			log.Printf("spool add error: %v", err)
		}

		samples, commit := sp.Take(spoolCapacity)
		if len(samples) == 0 {
			return
		}

		payload := wire.Payload{
			V:            1,
			AgentVersion: agentVersion,
			SentAt:       now.Unix(),
			Samples:      samples,
		}

		sendInventory := lastInventorySent.IsZero() || now.Sub(lastInventorySent) >= inventoryRefresh
		if sendInventory {
			var dockerImgs []wire.Software
			if dockerCli != nil {
				dockerImgs, _ = dockerCli.Images(ctx)
			}
			sw, facts := software.CollectWithProc(ctx, dockerImgs, cfg.ProcRoot)
			if cfg.LogTail {
				facts.Logins = posture.Logins(ctx)
			}
			payload.Facts = &facts
			payload.Software = sw
		}

		if err := pushCli.Send(ctx, payload); err != nil {
			switch {
			case errors.Is(err, push.ErrUnauthorized):
				if !loggedUnauthorized {
					log.Printf("push unauthorized (401), keeping samples spooled")
					loggedUnauthorized = true
				}
			case errors.Is(err, push.ErrRejected):
				log.Printf("push rejected (%v), dropping batch", err)
				commit()
			default:
				log.Printf("push failed: %v", err)
			}
			return
		}

		commit()
		loggedUnauthorized = false
		if sendInventory {
			lastInventorySent = now
		}
	}

	step()
	ticker := time.NewTicker(cfg.Interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
			step()
		}
	}
}
