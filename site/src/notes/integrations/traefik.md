## Turn on its metrics

CtrlCenter reads Traefik's Prometheus metrics. Turn them on in Traefik's static configuration:

```yaml title="traefik.yml"
metrics:
  prometheus: {}
```

Or, as a command-line flag, `--metrics.prometheus=true`. Restart Traefik. Its metrics are then at `/metrics` on its dashboard's port, 8080, so CtrlCenter's address for it is that port's, such as `http://192.168.1.10:8080`.

If that port isn't open to CtrlCenter, give the metrics an entrypoint of their own and use its address:

```yaml title="traefik.yml"
entryPoints:
  metrics:
    address: ":8082"
metrics:
  prometheus:
    entryPoint: metrics
```

A server counts as down when its service's health check says so. A service without a health check counts its servers as up. Traefik 2 and 3 both work.
