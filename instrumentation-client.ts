// Runs in the browser before any of the app's own code.

// zod tries `Function("")` once to see whether it may compile its checks, and
// catches the answer. The site's Content-Security-Policy allows no eval, so
// every page with zod in it reported a refusal, among which a real one would
// have gone unseen (#1153). This is where zod keeps its settings, set as
// `z.config({ jitless: true })` would, without loading zod on pages that have
// none. The smoke fails on any refusal, so a zod that moves it is noticed.
(globalThis as { __zod_globalConfig?: { jitless?: boolean } }).__zod_globalConfig = { jitless: true };

export {};
