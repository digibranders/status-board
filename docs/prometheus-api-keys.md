# Prometheus and API keys

Metrics are exposed at `/metrics` and are protected with HTTP Basic authentication.

- **API keys disabled (default):** log in with your normal username and password.
- **API keys enabled:** create a key under **Settings → API Keys**. Use any username and the key as the password. Keys
  can expire and can be disabled or deleted at any time.

```yaml
scrape_configs:
  - job_name: status-board
    scheme: https
    static_configs:
      - targets: ["status.example.com"]
    basic_auth:
      username: metrics
      password: "<api key>"
```

API-key requests are rate limited to 60 per minute.
