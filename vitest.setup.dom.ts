// Setup for the jsdom test project (vitest.config.mts). Testing Library only
// auto-unmounts between tests when vitest globals are on; they aren't here.
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});

// jsdom has no scrolling: its scrollBy does nothing but report "Not
// implemented" to the console, ninety-odd times a run, outside Vitest's
// `silent`. Doing nothing quietly is the same to every test; one that cares
// spies on it (SetupWizard.test.tsx).
window.scrollBy = () => {};
