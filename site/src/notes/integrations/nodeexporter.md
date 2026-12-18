## Run it so it reads the host

Prometheus's node exporter reports the machine it runs on. In a container, give it the host's root, as its own instructions do, or it reports the container's disk rather than the host's:

```yaml title="docker-compose.yml"
services:
  node-exporter:
    image: quay.io/prometheus/node-exporter:latest
    command: --path.rootfs=/host
    network_mode: host
    pid: host
    volumes:
      - /:/host:ro,rslave
    restart: unless-stopped
```

It answers on port 9100: use `http://<the host's address>:9100` in CtrlCenter. Connect one for each machine you want to watch.
