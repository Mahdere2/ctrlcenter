## If it won't connect

- **It worked once, then stopped.** TrueNAS 25.04 and later cancel a key that signs in to their WebSocket API over plain http: through a proxy that talks plain http to TrueNAS, or from another tool given the same key. Reset the key in TrueNAS and use the `https://` address, all the way to TrueNAS.
- **TrueNAS is behind a reverse proxy.** The proxy has to reach TrueNAS over https and let CtrlCenter's own address through any access list. It should pass WebSockets on too: without them CtrlCenter falls back to TrueNAS's older REST API, which TrueNAS is phasing out.
