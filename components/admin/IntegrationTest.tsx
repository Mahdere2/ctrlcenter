"use client";

import { useState } from "react";
import type { ServiceId } from "@/lib/services/ids";
import { sayError, serviceTrouble } from "@/lib/service-errors";
import TestConnectionButton from "./TestConnectionButton";

// `warning`: what works but isn't all there, such as a part the key can't
// read and so isn't watched (#651), said in amber under the connection.
type Result = { ok?: boolean; detail?: string; error?: string; warning?: string };

// "Test connection" button for an Integrations card: probes the values
// currently in the form (before saving) via the admin-only /api/monitor/test
// route, and names what answered ("qBittorrent v5.0.1") so the admin knows the
// right service is on the other end. A thin adapter over TestConnectionButton.
export default function IntegrationTest({
  service,
  integration,
  url,
  username,
  password,
  apiKey,
  allowInsecureTls,
  onAnswer,
  refusedHere = false,
}: {
  service: ServiceId;
  // The integration being edited (#300): env references and legacy env
  // names apply only when probing its saved URL.
  integration: string;
  url: string;
  username?: string;
  password?: string;
  apiKey?: string;
  allowInsecureTls?: boolean;
  // What the service answered of what was sent (#651's try-out): its
  // refusal of the key or password, in its words, or null for any other
  // answer. The form takes a refusal over, saying it by the field and
  // sending that key no more, and returns true when it has, so this says
  // nothing of it; any other answer ends what it said of one before.
  onAnswer?: (refusal: string | null, sent: { url: string; username: string; password: string; apiKey: string }) => boolean;
  // The form says the service turned down what's in it now: nothing beside
  // the button says otherwise (#651's try-out: a refusal and a ✓ at once).
  refusedHere?: boolean;
}) {
  const [saidElsewhere, setSaidElsewhere] = useState(false);
  // What was tested, and what's in the form now: an answer belongs to the
  // values it was given, and isn't shown under others typed since (#651's
  // try-out: a ✓ under a wrong key, a refusal under the right one).
  const values = JSON.stringify([url, username ?? "", password ?? "", apiKey ?? "", allowInsecureTls ?? false]);
  const [tested, setTested] = useState<string | null>(null);
  return (
    <TestConnectionButton<Result>
      endpoint="/api/monitor/test"
      body={{ service, integration, url, username, password, apiKey, allowInsecureTls }}
      label="Test connection"
      pendingLabel="Testing…"
      disabled={url.trim() === ""}
      onResult={(data) => {
        setTested(values);
        const refusal = !data.ok && typeof data.error === "string" && serviceTrouble(data.error) === "refused" ? data.error : null;
        const taken = onAnswer?.(refusal, { url, username: username ?? "", password: password ?? "", apiKey: apiKey ?? "" }) === true;
        setSaidElsewhere(refusal !== null && taken);
      }}
      renderResult={(data) =>
        saidElsewhere || refusedHere || tested !== values ? null : data.ok ? (
          <span className="text-xs">
            <span className="text-status-up">✓ Connected{data.detail ? ` — ${data.detail}` : ""}</span>
            {data.warning && <span className="mt-1 block text-status-warning">{data.warning}.</span>}
          </span>
        ) : (
          <span className="text-xs text-status-down">✗ {data.error && sayError(data.error)}</span>
        )
      }
    />
  );
}
