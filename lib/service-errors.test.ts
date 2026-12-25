import { describe, it, expect } from "vitest";
import { PORT_REFUSED } from "./check-failure";
import { sayError, serviceTrouble, troubleLine, troubleTitle } from "./service-errors";

// #704: a refused key read "Sonarr can't be reached", though Sonarr answered.
describe("what an integration's error says of the service", () => {
  it("tells no answer from a refused sign-in from anything else", () => {
    for (const e of ["Couldn't connect", "Timed out", "Connection closed", "Session closed", "Connection lost, or the response was too large"]) {
      expect(serviceTrouble(e), e).toBe("unreachable");
    }
    for (const e of [
      "Invalid API key",
      "Invalid API key, or it isn't admin's",
      "Login failed — check the username and password",
      "NPM refused the sign-in",
      "Sign-in refused — check the API key",
      "Sign-in refused — check the username and password",
      "HTTP 401",
      "HTTP 403",
    ]) {
      expect(serviceTrouble(e), e).toBe("refused");
    }
    for (const e of ["HTTP 500", "HTTP 4010", "Not a JSON response", "Set a valid http(s) URL"]) {
      expect(serviceTrouble(e), e).toBe("other");
    }
  });

  it("heads each as it is", () => {
    expect(troubleTitle("Sonarr", "Couldn't connect")).toBe("Sonarr can't be reached");
    // Slow, it may be up (#1138).
    expect(troubleTitle("Sonarr", "Timed out")).toBe("Sonarr took too long to answer");
    expect(troubleTitle("Sonarr", "Invalid API key")).toBe("Sonarr refused the sign-in");
    expect(troubleTitle("Sonarr", "HTTP 500")).toBe("Sonarr isn't working");
  });

  // The Integrations deck's list of what's wrong, under each service's name.
  it("says each as a line under the service's name", () => {
    expect(troubleLine("Timed out")).toBe("It took too long to answer");
    expect(troubleLine("Invalid API key")).toBe("Refused the sign-in: Invalid API key");
    expect(troubleLine("HTTP 500")).toBe("Not working: HTTP 500 — an error of its own, which its logs may explain");
    expect(troubleLine("Sign-in refused — check the API token")).toBe("Refused the sign-in — check the API token");
    expect(troubleLine(null)).toBe("Can't reach it");
  });

  // #1136: a bare "HTTP 404" or "Not a JSON response" left the admin with
  // nothing to act on.
  it("says what a bare status means, and leaves what already says it", () => {
    expect(sayError("HTTP 404")).toBe("HTTP 404 — nothing is at this address, or its version is too old to have it");
    expect(sayError("Not a JSON response")).toContain("check the address");
    for (const e of ["HTTP 418", "Invalid API key", "Connection refused", "Timed out after 10s"]) expect(sayError(e), e).toBe(e);
  });

  // #916: "Can't reach it: Couldn't connect" said it twice, and Test
  // connection said "Couldn't connect" where an app's check said why.
  it("says a bare failed connection once, and one with a reason as unreachable", () => {
    expect(troubleLine("Couldn't connect")).toBe("Can't reach it");
    for (const e of ["Connection refused", "Name not found", PORT_REFUSED, "Certificate not trusted", "Timed out after 10s"]) {
      expect(serviceTrouble(e), e).toBe("unreachable");
    }
    expect(troubleLine("Connection refused")).toBe("Can't reach it: Connection refused");
    expect(troubleTitle("Sonarr", "Name not found")).toBe("Sonarr can't be reached");
  });
});
