## Turn on its metrics

CtrlCenter reads Caddy's Prometheus metrics. Add `metrics` to the Caddyfile's global options, so Caddy counts its requests, and serve the metrics on a site of their own:

```text title="Caddyfile"
{
	metrics
}

:9180 {
	metrics
}
```

Reload Caddy, then use that site's address in CtrlCenter, such as `http://192.168.1.10:9180`.

Caddy's admin endpoint serves the same metrics at `/metrics`. It can also change Caddy's configuration, and has no password, so keep it off your network, and give the metrics a site of their own as above.

An upstream counts as down when its health checks say so: `health_uri` in its `reverse_proxy` block.
