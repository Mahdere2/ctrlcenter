// How long a typed key or password waits before it's tried against its
// service and saved (#1099), where the rest of the editor waits 600ms: a
// breath mid-typing tried half a key. Its own module so tests can shorten it.
export const SECRET_SAVE_DELAY_MS = 3_000;
