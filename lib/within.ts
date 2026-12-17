// `read`'s answer, if it comes within `ms`. Late, it goes on, for whoever
// shows it to stream it in with, or for the next visit to find (#955):
// the board's calendars and feeds, the reading page's feeds (#841) and the
// Media page's sources (#840) are each drawn without a slow one rather
// than held for it.
export async function within<T>(read: Promise<T>, ms: number): Promise<{ late: true } | { late: false; value: T }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    read.then((value) => ({ late: false as const, value })),
    new Promise<{ late: true }>((resolve) => {
      timer = setTimeout(() => resolve({ late: true }), ms);
    }),
  ]);
  clearTimeout(timer);
  return result;
}
