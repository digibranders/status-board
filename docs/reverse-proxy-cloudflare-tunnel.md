# Cloudflare Tunnel

Status Board can run `cloudflared` for you (it is included in the Docker image).

1. In the Cloudflare Zero Trust dashboard, create a tunnel and copy its token.
2. Add a public hostname to the tunnel that points to `http://localhost:3001`.
3. In Status Board, open **Settings → Reverse Proxy**, paste the token and press **Start cloudflared**.

To start the tunnel on every boot, set the token in the environment instead:

```yaml
services:
  status-board:
    environment:
      STATUS_BOARD_CLOUDFLARED_TOKEN: "<token>"
```

The tunnel is a reverse proxy, so also enable **Trust Proxy** in the same settings page.
