package docker

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/digibranders/status-board/agent/internal/wire"
)

// Info holds container metadata read from the Docker Engine API.
type Info struct {
	Name     string
	Labels   map[string]string
	Restarts int
	Image    string
}

// Client talks read-only to a local Docker Unix socket.
type Client struct {
	httpClient *http.Client
}

// New creates a Client for socketPath, or returns nil when socketPath is empty.
func New(socketPath string) *Client {
	if socketPath == "" {
		return nil
	}
	dialer := &net.Dialer{Timeout: 3 * time.Second}
	transport := &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return dialer.DialContext(ctx, "unix", socketPath)
		},
	}
	return &Client{
		httpClient: &http.Client{
			Transport: transport,
			Timeout:   3 * time.Second,
		},
	}
}

type containerJSON struct {
	ID           string            `json:"Id"`
	Names        []string          `json:"Names"`
	Image        string            `json:"Image"`
	Labels       map[string]string `json:"Labels"`
	RestartCount int               `json:"RestartCount"`
}

type imageJSON struct {
	RepoTags []string `json:"RepoTags"`
}

// Containers lists containers keyed by their 12-character short ID.
func (c *Client) Containers(ctx context.Context) (map[string]Info, error) {
	if c == nil {
		return map[string]Info{}, nil
	}
	var raw []containerJSON
	if err := c.getJSON(ctx, "http://docker/containers/json", &raw); err != nil {
		return nil, err
	}
	out := make(map[string]Info, len(raw))
	for _, item := range raw {
		short := item.ID
		if len(short) > 12 {
			short = short[:12]
		}
		if short == "" {
			continue
		}
		name := short
		if len(item.Names) > 0 && item.Names[0] != "" {
			name = strings.TrimPrefix(item.Names[0], "/")
		}
		labels := make(map[string]string, len(item.Labels))
		for k, v := range item.Labels {
			labels[k] = v
		}
		out[short] = Info{
			Name:     name,
			Labels:   labels,
			Restarts: item.RestartCount,
			Image:    item.Image,
		}
	}
	return out, nil
}

// Images lists tagged Docker images as Software inventory entries.
func (c *Client) Images(ctx context.Context) ([]wire.Software, error) {
	if c == nil {
		return nil, nil
	}
	var raw []imageJSON
	if err := c.getJSON(ctx, "http://docker/images/json", &raw); err != nil {
		return nil, err
	}
	seen := make(map[string]struct{})
	var out []wire.Software
	for _, img := range raw {
		for _, tag := range img.RepoTags {
			if tag == "" || tag == "<none>:<none>" {
				continue
			}
			if _, ok := seen[tag]; ok {
				continue
			}
			seen[tag] = struct{}{}
			name, version := splitRepoTag(tag)
			out = append(out, wire.Software{
				Name:    name,
				Version: version,
				Source:  "docker-image",
			})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Name != out[j].Name {
			return out[i].Name < out[j].Name
		}
		return out[i].Version < out[j].Version
	})
	return out, nil
}

func splitRepoTag(repoTag string) (string, string) {
	lastColon := strings.LastIndex(repoTag, ":")
	lastSlash := strings.LastIndex(repoTag, "/")
	if lastColon > lastSlash && lastColon > 0 {
		return repoTag[:lastColon], repoTag[lastColon+1:]
	}
	return repoTag, "latest"
}

func (c *Client) getJSON(ctx context.Context, url string, dst any) error {
	reqCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("docker API status %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(dst)
}
