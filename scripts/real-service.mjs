// A catalogue integration checked against the real service (agreed with the
// maintainer on 2026-12-16): the service's own image, started here and set up
// as someone would set it up, then asked what its definition asks through
// the app's own engine (lib/services/catalog/real-service.test.ts). A full
// integration with a recipe (Home Assistant, #651) is asked through its own
// client, by a test of its own (the recipe's `full`). A fake
// written from the same reading of the docs as the definition can't catch a
// misreading; the service itself can.
//
//   node scripts/real-service.mjs <id>            check it against its definition
//   node scripts/real-service.mjs <id> --record   and record what it answered, its version
//                                                 and the date, in lib/services/catalog/checked/<id>.json
//                                                 (a full integration's in lib/services/checked/)
//   node scripts/real-service.mjs <id> --keep     leave it running, and print its address and sign-in
//   node scripts/real-service.mjs --list          the services it can start
//
// With a recording there already, a check also fails when a field that had
// a value then has none now: how a new version of the service shows it moved
// something (.github/workflows/services.yml runs each, weekly).
//
// Needs Docker. A cloud session has it but doesn't run it: start it with
// `nohup dockerd > /tmp/dockerd.log 2>&1 &`. Each service runs on Docker's
// own network, its port published at the same number here: not on the
// host's, where an image (all `latest`, some from Docker Hub) could reach
// what listens on this machine's loopback, a cloud session's proxy among
// them. One that can't be set up from outside (no
// image, or a first run only its own page can do) has no recipe here, and
// its page on the site says it hasn't been checked against a running one.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const CHECKED = path.join(ROOT, "lib/services/catalog/checked");
// A full integration's recording (#651).
const FULL_CHECKED = path.join(ROOT, "lib/services/checked");
const PASS = "ctrlcenter-checked";

const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(url, body, headers = {}) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    return {}; // not JSON: Audiobookshelf's /init answers "OK"
  }
}

// The Servarr apps write their API key into config.xml on first start.
const servarr = (image, port) => ({
  image,
  port,
  ready: "/ping",
  setup: (name) => ({ key: sh("docker", ["exec", name, "sh", "-c", "grep -o '<ApiKey>[^<]*' /config/config.xml | cut -d'>' -f2"]) }),
});

// Each service CtrlCenter's catalogue knows that can be started and set up
// here: its image, the port it answers on, a path that answers once it's
// up, what its container needs (`env`, `files` copied in before it starts,
// `flags` for docker run, `args` for the image), and how to get the key or
// sign-in the definition asks for.
export const RECIPES = {
  prowlarr: servarr("ghcr.io/linuxserver/prowlarr:latest", 9696),
  lidarr: servarr("ghcr.io/linuxserver/lidarr:latest", 8686),
  transmission: {
    image: "ghcr.io/linuxserver/transmission:latest",
    port: 9091,
    ready: "/transmission/web/",
    env: { USER: "ctrlcenter", PASS },
    setup: () => ({ user: "ctrlcenter", pass: PASS }),
  },
  deluge: {
    image: "ghcr.io/linuxserver/deluge:latest",
    port: 8112,
    ready: "/",
    // The web UI's password on a first start. A first start's web UI isn't
    // connected to its daemon yet (its Connection Manager does that), so
    // connect it, as someone would once, and wait until it is: the web UI
    // answers before the daemon listens.
    setup: async (_, url) => {
      const call = async (cookie, method, params) => {
        const res = await fetch(`${url}/json`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ method, params, id: 1 }) });
        const body = await res.json();
        if (body.error) throw new Error(`Deluge's ${method}: ${body.error.message}`);
        return { result: body.result, cookie: (res.headers.get("set-cookie") ?? cookie).split(";")[0] };
      };
      const signIn = await call("", "auth.login", ["deluge"]);
      if (signIn.result !== true) throw new Error("Deluge's web UI refused its first-start password");
      for (let i = 0; i < 60; i++) {
        const [host] = (await call(signIn.cookie, "web.get_hosts", [])).result ?? [];
        if (host) await call(signIn.cookie, "web.connect", [host[0]]).catch(() => {});
        if ((await call(signIn.cookie, "web.connected", [])).result === true) return { key: "deluge" };
        await sleep(1000);
      }
      throw new Error("Deluge's web UI never connected to its daemon");
    },
  },
  glances: {
    image: "nicolargo/glances:latest",
    port: 61208,
    ready: "/api/4/status",
    env: { GLANCES_OPT: "-w --disable-webui" },
    // No password set: it takes any sign-in, as the definition allows.
    setup: () => ({ user: "glances", pass: PASS }),
  },
  pihole: {
    image: "ghcr.io/pi-hole/pihole:latest",
    port: 8053,
    ready: "/api/info/login",
    env: { FTLCONF_webserver_port: "8053", FTLCONF_webserver_api_password: PASS, FTLCONF_dns_port: "5353" },
    setup: () => ({ key: PASS }),
  },
  scrutiny: {
    image: "ghcr.io/analogj/scrutiny:master-omnibus",
    port: 8080,
    ready: "/api/health",
    setup: () => ({}),
  },
  audiobookshelf: {
    image: "ghcr.io/advplyr/audiobookshelf:latest",
    port: 13378,
    ready: "/healthcheck",
    env: { PORT: "13378" },
    // Its first run makes the root user; signing in gives that user's token.
    setup: async (_, url) => {
      await post(`${url}/init`, { newRoot: { username: "root", password: PASS } });
      const signedIn = await post(`${url}/login`, { username: "root", password: PASS });
      return { key: signedIn.user?.accessToken ?? signedIn.user?.token };
    },
  },
  beszel: {
    image: "ghcr.io/henrygd/beszel/beszel:latest",
    port: 8090,
    ready: "/api/health",
    // Its first user, from the environment, as its docs' compose file does.
    env: { USER_EMAIL: "ctrlcenter@example.com", USER_PASSWORD: PASS },
    setup: () => ({ user: "ctrlcenter@example.com", pass: PASS }),
  },
};

// A value a service writes to a file in its container on first start, read
// once it's there: the file can come a little after the web page answers.
async function fromFile(name, command) {
  for (let i = 0; i < 30; i++) {
    const out = spawnSync("docker", ["exec", name, "sh", "-c", command], { encoding: "utf8" }).stdout.trim();
    if (out) return out;
    await sleep(1000);
  }
  throw new Error(`nothing came of: ${command}`);
}

const basic = (user, pass) => ({ Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` });

// The nine added in #1131.
Object.assign(RECIPES, {
  sabnzbd: {
    image: "ghcr.io/linuxserver/sabnzbd:latest",
    port: 8080,
    ready: "/",
    setup: async (name) => ({ key: await fromFile(name, "grep -m1 '^api_key' /config/sabnzbd.ini | cut -d= -f2 | tr -d ' '") }),
  },
  nzbget: {
    image: "ghcr.io/linuxserver/nzbget:latest",
    port: 6789,
    ready: "/",
    env: { NZBGET_USER: "ctrlcenter", NZBGET_PASS: PASS },
    setup: () => ({ user: "ctrlcenter", pass: PASS }),
  },
  bazarr: {
    image: "ghcr.io/linuxserver/bazarr:latest",
    port: 6767,
    ready: "/",
    setup: async (name) => ({ key: await fromFile(name, "sed -n '/^auth:/,/^[a-z]/p' /config/config/config.yaml | grep apikey | awk '{print $2}'") }),
  },
  komga: {
    image: "ghcr.io/gotson/komga:latest",
    port: 25600,
    ready: "/",
    // Its first user claims the server; that user then makes an API key.
    setup: async (_, url) => {
      await post(`${url}/api/v1/claim`, {}, { "X-Komga-Email": "ctrlcenter@example.com", "X-Komga-Password": PASS });
      const made = await post(`${url}/api/v2/users/me/api-keys`, { comment: "ctrlcenter" }, basic("ctrlcenter@example.com", PASS));
      // Its answers don't say its version, and its image's label is its
      // base's (Ubuntu's "26.04"): its actuator does.
      const info = await fetch(`${url}/actuator/info`, { headers: { "X-API-Key": made.key } }).then((r) => r.json());
      return { key: made.key, version: info?.build?.version };
    },
  },
  tdarr: {
    image: "ghcr.io/haveagitgat/tdarr:latest",
    port: 8265,
    ready: "/api/v2/status",
    // Its sign-in off, as the definition takes it without a key.
    env: { internalNode: "false", auth: "false" },
    setup: () => ({}),
  },
  syncthing: {
    image: "ghcr.io/linuxserver/syncthing:latest",
    port: 8384,
    ready: "/rest/noauth/health",
    setup: async (name) => ({ key: await fromFile(name, "grep -o '<apikey>[^<]*' /config/config.xml | cut -d'>' -f2") }),
  },
  netdata: {
    image: "ghcr.io/netdata/netdata:stable",
    port: 19999,
    ready: "/api/v1/info",
    setup: () => ({}),
  },
  technitium: {
    image: "technitium/dns-server:latest",
    port: 5380,
    ready: "/",
    env: { DNS_SERVER_ADMIN_PASSWORD: PASS },
    // A token that doesn't expire, as its Create Token makes.
    setup: async (_, url) => {
      const res = await fetch(`${url}/api/user/createToken?user=admin&pass=${PASS}&tokenName=ctrlcenter`);
      const made = await res.json();
      if (made.status !== "ok") throw new Error(`Technitium's createToken: ${made.errorMessage ?? made.status}`);
      return { key: made.token };
    },
  },
  changedetection: {
    image: "ghcr.io/dgtlmoon/changedetection.io:latest",
    port: 5000,
    ready: "/",
    setup: async (name) => ({
      key: await fromFile(name, `python3 -c "import json;print(json.load(open('/datastore/changedetection.json'))['settings']['application']['api_access_token'])" 2>/dev/null`),
    }),
  },
});

// --- The /metrics readers (#818) ---

// Traefik with its metrics on its one entrypoint, a service whose server
// answers (Traefik's own ping) and one whose server doesn't, each with a
// health check, so a server down has something to count.
const TRAEFIK_STATIC = `entryPoints:
  web:
    address: ":8081"
ping:
  entryPoint: web
metrics:
  prometheus:
    entryPoint: web
    addServicesLabels: true
providers:
  file:
    filename: /etc/traefik/dynamic.yml
`;
const TRAEFIK_DYNAMIC = `http:
  middlewares:
    to-ping:
      replacePath: { path: /ping }
  routers:
    up:
      rule: "PathPrefix(\`/up\`)"
      service: up
      middlewares: [to-ping]
    down:
      rule: "PathPrefix(\`/down\`)"
      service: down
  services:
    up:
      loadBalancer:
        healthCheck: { path: /ping, interval: 2s, timeout: 1s }
        servers: [{ url: "http://127.0.0.1:8081" }]
    down:
      loadBalancer:
        healthCheck: { path: /, interval: 2s, timeout: 1s }
        servers: [{ url: "http://127.0.0.1:9" }]
`;

// Caddy with its metrics on a site of their own, as the definition's hint
// says, an upstream that answers and one that doesn't.
const CADDYFILE = `{
	metrics
}
:9180 {
	handle /metrics {
		metrics
	}
	handle /up/* {
		reverse_proxy 127.0.0.1:9181
	}
	handle /down/* {
		reverse_proxy 127.0.0.1:9 {
			health_uri /
			health_interval 2s
		}
	}
}
:9181 {
	respond "up" 200
}
`;

// Requests through it, some answered, some failing, then a wait for its
// health checks to find the server that's down.
async function someTraffic(url, paths) {
  for (let i = 0; i < 5; i++) for (const p of paths) await fetch(`${url}${p}`).catch(() => {});
  await sleep(5000);
}

Object.assign(RECIPES, {
  traefik: {
    image: "traefik:latest",
    port: 8081,
    ready: "/ping",
    files: { to: "/etc/traefik", contents: { "traefik.yml": TRAEFIK_STATIC, "dynamic.yml": TRAEFIK_DYNAMIC } },
    setup: async (_, url) => {
      await someTraffic(url, ["/up", "/down", "/nowhere"]);
      return {};
    },
  },
  caddy: {
    image: "caddy:latest",
    port: 9180,
    ready: "/metrics",
    files: { to: "/etc/caddy", contents: { Caddyfile: CADDYFILE } },
    // Caddy brings its upstreams' health into its metrics every few
    // seconds, later than its health checks find them.
    setup: async (_, url) => {
      await someTraffic(url, ["/up/x", "/down/x", "/nowhere"]);
      for (let i = 0; i < 30; i++) {
        const metrics = await fetch(`${url}/metrics`).then((r) => r.text());
        if (/caddy_reverse_proxy_upstreams_healthy\{upstream="127\.0\.0\.1:9"\} 0/.test(metrics)) return {};
        await sleep(1000);
      }
      throw new Error("Caddy's metrics never said its down upstream was down");
    },
  },
  // Its host's root as node-exporter's documented run mounts it, here a
  // small tmpfs of its own rather than this machine's disk.
  nodeexporter: {
    image: "quay.io/prometheus/node-exporter:latest",
    port: 9100,
    ready: "/metrics",
    flags: ["--tmpfs", "/host:size=64m"],
    args: ["--path.rootfs=/host"],
    setup: () => ({}),
  },
});

// --- Home Assistant (#651), a full integration ---

// Its configuration, before its first start: the demo integration's
// entities (update entities among them), a battery that's low, a sensor
// that's unavailable, and an automation whose trigger doesn't exist, which
// Home Assistant raises a repair for and leaves unavailable.
const HA_CONFIG = `default_config:
demo:
template:
  - sensor:
      - name: "Hallway sensor battery"
        unique_id: ctrlcenter_hallway_battery
        device_class: battery
        unit_of_measurement: "%"
        state: "12"
      - name: "Garage door sensor"
        unique_id: ctrlcenter_garage_door
        state: "{{ 1 }}"
        availability: "{{ false }}"
automation:
  - id: ctrlcenter_porch
    alias: "Porch light at sunset"
    triggers:
      - trigger: sun
        event: sunset
    actions:
      - action: light.turn_on
        target:
          entity_id: light.bed_light
  - id: ctrlcenter_broken
    alias: "Broken automation"
    triggers:
      - trigger: not_a_trigger
    actions: []
`;

// A session on its WebSocket API, for what has no REST form: making a
// long-lived token.
async function haSocket(url, token, command) {
  const ws = new WebSocket(`${url.replace(/^http/, "ws")}/api/websocket`);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Home Assistant's WebSocket API didn't answer")), 30_000);
      ws.addEventListener("message", (ev) => {
        const m = JSON.parse(ev.data);
        if (m.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: token }));
        else if (m.type === "auth_ok") ws.send(JSON.stringify({ ...command, id: 1 }));
        else if (m.type === "auth_invalid") reject(new Error(`Home Assistant refused the token: ${m.message}`));
        else if (m.id === 1) {
          clearTimeout(timer);
          if (m.success) resolve(m.result);
          else reject(new Error(`Home Assistant's ${command.type}: ${m.error?.message}`));
        }
      });
      ws.addEventListener("error", () => reject(new Error("Home Assistant's WebSocket API failed")));
    });
  } finally {
    ws.close();
  }
}

// Onboard it as its first page would (the owner, then the rest of the
// steps), wait until it has started, raise a notification as an
// automation would, and make the long-lived token CtrlCenter is given.
async function haSetup(_, url) {
  const client = `${url}/`;
  const { auth_code: code } = await post(`${url}/api/onboarding/users`, { client_id: client, name: "Owner", username: "owner", password: PASS, language: "en" });
  const res = await fetch(`${url}/auth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: client }) });
  if (!res.ok) throw new Error(`Home Assistant's /auth/token: HTTP ${res.status}`);
  const { access_token: token } = await res.json();
  const bearer = { Authorization: `Bearer ${token}` };
  await post(`${url}/api/onboarding/core_config`, {}, bearer);
  await post(`${url}/api/onboarding/analytics`, {}, bearer);
  await post(`${url}/api/onboarding/integration`, { client_id: client, redirect_uri: `${url}/?auth_callback=1` }, bearer);
  let config = {};
  for (let i = 0; i < 120 && config.state !== "RUNNING"; i++) {
    if (i > 0) await sleep(1000);
    config = await fetch(`${url}/api/config`, { headers: bearer }).then((r) => r.json());
  }
  if (config.state !== "RUNNING") throw new Error(`Home Assistant didn't finish starting: ${config.state}`);
  await post(
    `${url}/api/services/persistent_notification/create`,
    { notification_id: "ctrlcenter_leak", title: "Water leak in the laundry room", message: "The **laundry leak sensor** reported water. Check under the washing machine." },
    bearer
  );
  const key = await haSocket(url, token, { type: "auth/long_lived_access_token", client_name: "CtrlCenter", lifespan: 30 });
  return { key, version: config.version };
}

// The full integrations with a recipe: each has its own test, run as the
// catalogue's is, and its recording in lib/services/checked/.
Object.assign(RECIPES, {
  homeassistant: {
    image: "ghcr.io/home-assistant/home-assistant:stable",
    port: 8123,
    ready: "/api/onboarding",
    files: { to: "/config", contents: { "configuration.yaml": HA_CONFIG } },
    setup: haSetup,
    full: "lib/services/homeassistant.real.test.ts",
  },
});

// The catalogue's services with no recipe, and why: their pages say they
// haven't been checked against a running one. Each wants a way in.
export const UNCHECKED = {
  uptimekuma: "its status page has to be made in its own UI (a socket.io session) first",
  immich: "it needs its database and cache containers, and an admin signed up first",
  speedtest: "its API token is made in its own UI",
};

async function waitFor(url, seconds = 180) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // not listening yet
    }
    await sleep(1000);
  }
  throw new Error(`${url} didn't answer within ${seconds} seconds`);
}

async function main(args) {
  if (args[0] === "--list" || args.length === 0) {
    console.log(Object.keys(RECIPES).join("\n"));
    return args.length === 0 ? 2 : 0;
  }
  const id = args[0];
  const recipe = RECIPES[id];
  if (!recipe) {
    console.error(`No recipe for "${id}": it knows ${Object.keys(RECIPES).join(", ")}.`);
    return 2;
  }
  const record = args.includes("--record");
  const keep = args.includes("--keep");
  const name = `ctrlcenter-real-${id}`;
  const url = `http://127.0.0.1:${recipe.port}`;

  spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
  console.log(`Starting ${recipe.image}…`);
  const env = Object.entries(recipe.env ?? {}).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  try {
    const platform = `linux/${process.arch === "arm64" ? "arm64" : "amd64"}`;
    // Registries limit pulls, and GitHub's runners share their addresses:
    // a refused pull is tried again, a little later each time.
    for (let attempt = 1; ; attempt++) {
      const pulled = spawnSync("docker", ["pull", "-q", "--platform", platform, recipe.image], { encoding: "utf8" });
      if (pulled.status === 0) break;
      if (attempt === 4) throw new Error(`its image couldn't be pulled: ${pulled.stderr.trim().split("\n").at(-1)}`);
      await sleep(attempt * 15_000);
    }
    const port = `127.0.0.1:${recipe.port}:${recipe.port}`;
    // A service whose files go in before it first starts is made, given
    // them, then started.
    const started = recipe.files
      ? spawnSync("docker", ["create", "--platform", platform, "--name", name, "-p", port, ...env, ...(recipe.flags ?? []), recipe.image, ...(recipe.args ?? [])], { encoding: "utf8" })
      : spawnSync("docker", ["run", "-d", "--platform", platform, "--name", name, "-p", port, ...env, ...(recipe.flags ?? []), recipe.image, ...(recipe.args ?? [])], { encoding: "utf8" });
    if (started.status === 0 && recipe.files) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
      for (const [file, contents] of Object.entries(recipe.files.contents)) fs.writeFileSync(path.join(dir, file), contents);
      const copied = spawnSync("docker", ["cp", `${dir}/.`, `${name}:${recipe.files.to}`], { encoding: "utf8" });
      fs.rmSync(dir, { recursive: true, force: true });
      if (copied.status !== 0) throw new Error(`its files couldn't be copied in: ${copied.stderr.trim()}`);
      const begun = spawnSync("docker", ["start", name], { encoding: "utf8" });
      if (begun.status !== 0) throw new Error(`its image didn't start: ${begun.stderr.trim().split("\n").at(-1)}`);
    }
    if (started.status !== 0) {
      const lines = started.stderr.trim().split("\n");
      throw new Error(`its image didn't start: ${lines.find((l) => /error/i.test(l)) ?? lines.at(-1)}`);
    }
    await waitFor(`${url}${recipe.ready}`);
    const login = await recipe.setup(name, url);
    const recording = path.join(recipe.full ? FULL_CHECKED : CHECKED, `${id}.json`);
    const run = spawnSync("npx", ["vitest", "run", recipe.full ?? "lib/services/catalog/real-service.test.ts", "--silent=false"], {
      cwd: ROOT,
      encoding: "utf8",
      env: {
        ...process.env,
        REAL_SERVICE: id,
        REAL_URL: url,
        REAL_KEY: login.key ?? "",
        REAL_USER: login.user ?? "",
        REAL_PASS: login.pass ?? "",
        REAL_IMAGE: recipe.image,
        // What the service or its image says it is, for a service whose
        // answers don't say (linuxserver's build suffix left off).
        REAL_IMAGE_VERSION: login.version ?? spawnSync("docker", ["image", "inspect", "--format", '{{ index .Config.Labels "org.opencontainers.image.version" }}', recipe.image], { encoding: "utf8" })
          .stdout.trim()
          .replace(/(-r\d+)?-ls\d+$/, "")
          .replace(/^v(?=\d)/, ""),
        REAL_COMPARE: fs.existsSync(recording) ? recording : "",
        REAL_RECORD: record ? recording : "",
      },
    });
    const said = /REAL (\{.*\})/.exec(run.stdout)?.[1];
    if (said) {
      const { probe, snapshot, read } = JSON.parse(said);
      console.log(`probe     ${probe.ok ? "ok" : "FAILED"}: ${probe.detail ?? probe.error ?? ""}`);
      for (const f of snapshot?.fields ?? []) console.log(`field     ${f.label}: ${f.value ?? "(nothing)"}`);
      for (const t of snapshot?.trouble ?? []) console.log(`trouble   ${typeof t === "string" ? t : JSON.stringify(t)}`);
      // A full integration's: what it read of each part.
      for (const [part, value] of Object.entries(read ?? {})) console.log(`read      ${part}: ${value}`);
    }
    if (run.status !== 0) {
      console.log(run.stdout.split("\n").filter((l) => /FAIL|Error|expected|×/.test(l)).slice(0, 20).join("\n"));
      console.log(`FAIL  ${id} doesn't answer its ${recipe.full ? "client" : "definition"} as it should.`);
      return 1;
    }
    console.log(`ok    ${id} answers its ${recipe.full ? "client" : "definition"}${record ? `; recorded in ${path.relative(ROOT, recording)}` : ""}.`);
    if (keep) console.log(`It's running at ${url}${login.key ? `, key ${login.key}` : ""}${login.user ? `, sign in as ${login.user} / ${login.pass}` : ""}. Stop it with: docker rm -f ${name}`);
    return 0;
  } catch (e) {
    console.log(`FAIL  ${id}: ${e.message}`);
    console.log(spawnSync("docker", ["logs", "--tail", "30", name], { encoding: "utf8" }).stdout);
    return 1;
  } finally {
    if (!keep) spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
  }
}

if (import.meta.filename === process.argv[1]) process.exit(await main(process.argv.slice(2)));
