# Reverse proxy

Status Board uses WebSockets, so the proxy must forward the `Upgrade` header. Then enable
**Settings → Reverse Proxy → Trust Proxy**, so client IPs and the `X-Forwarded-*` headers are read correctly.

## nginx

```nginx
server {
    listen 443 ssl;
    server_name status.example.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Apache

Enable `mod_proxy`, `mod_proxy_http`, `mod_proxy_wstunnel` and `mod_rewrite`.

```apache
<VirtualHost *:443>
    ServerName status.example.com
    ProxyPreserveHost On
    RewriteEngine On
    RewriteCond %{HTTP:Upgrade} =websocket [NC]
    RewriteRule /(.*) ws://127.0.0.1:3001/$1 [P,L]
    ProxyPass / http://127.0.0.1:3001/
    ProxyPassReverse / http://127.0.0.1:3001/
</VirtualHost>
```

## Caddy

```caddy
status.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

## Traefik

Route to port `3001` of the container. Traefik forwards WebSocket upgrades automatically.

## Troubleshooting

- **Login works but the dashboard never loads, or the page keeps reconnecting:** the proxy is not forwarding the
  WebSocket upgrade.
- **"Origin (...) does not match host (...)" in the server log:** the `Host` seen by Status Board differs from the
  browser's origin. Make sure the proxy passes the original `Host` header.
- Set `STATUS_BOARD_WS_ORIGIN_CHECK=bypass` only as a last resort, as it disables the WebSocket origin check.
