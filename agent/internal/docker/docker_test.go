package docker

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestContainersMapsNameAndLabels(t *testing.T) {
	dir, err := os.MkdirTemp("/tmp", "sb-sock-")
	if err != nil {
		t.Fatalf("MkdirTemp: %v", err)
	}
	defer os.RemoveAll(dir)
	sock := filepath.Join(dir, "d.sock")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatalf("listen unix: %v", err)
	}
	defer ln.Close()

	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/containers/json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[
				{
					"Id": "abc123def4567890abcdef1234567890abcdef1234567890abcdef1234567890",
					"Names": ["/oyechats-web"],
					"Image": "ghcr.io/digibranders/oyechats:1.4.2",
					"Labels": {"com.docker.compose.project": "oyechats"}
				}
			]`))
		case "/images/json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[
				{"RepoTags": ["ghcr.io/digibranders/oyechats:1.4.2", "<none>:<none>"]}
			]`))
		default:
			http.NotFound(w, r)
		}
	}))
	srv.Listener = ln
	srv.Start()
	defer srv.Close()

	c := New(sock)
	if c == nil {
		t.Fatal("expected non-nil client")
	}

	got, err := c.Containers(context.Background())
	if err != nil {
		t.Fatalf("Containers: %v", err)
	}
	info, ok := got["abc123def456"]
	if !ok {
		t.Fatalf("expected 12-char id abc123def456, got %+v", got)
	}
	if info.Name != "oyechats-web" {
		t.Fatalf("expected leading / stripped -> oyechats-web, got %q", info.Name)
	}
	if info.Labels["com.docker.compose.project"] != "oyechats" {
		t.Fatalf("expected compose label oyechats, got %+v", info.Labels)
	}
	if info.Image != "ghcr.io/digibranders/oyechats:1.4.2" {
		t.Fatalf("unexpected image: %q", info.Image)
	}

	imgs, err := c.Images(context.Background())
	if err != nil {
		t.Fatalf("Images: %v", err)
	}
	if len(imgs) != 1 || imgs[0].Name != "ghcr.io/digibranders/oyechats" || imgs[0].Version != "1.4.2" || imgs[0].Source != "docker-image" {
		t.Fatalf("unexpected images: %+v", imgs)
	}
}

func TestSocketUnavailableReturnsError(t *testing.T) {
	c := New(filepath.Join(t.TempDir(), "missing.sock"))
	if _, err := c.Containers(context.Background()); err == nil {
		t.Fatal("expected error for missing socket")
	}
	if _, err := c.Images(context.Background()); err == nil {
		t.Fatal("expected error for missing socket on Images")
	}
}

func TestNilClientReturnsEmpty(t *testing.T) {
	c := New("")
	if c != nil {
		t.Fatalf("expected nil client for empty path, got %+v", c)
	}
	got, err := c.Containers(context.Background())
	if err != nil {
		t.Fatalf("Containers on nil: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected empty map, got %+v", got)
	}
	imgs, err := c.Images(context.Background())
	if err != nil {
		t.Fatalf("Images on nil: %v", err)
	}
	if len(imgs) != 0 {
		t.Fatalf("expected empty slice, got %+v", imgs)
	}
}
