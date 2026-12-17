// What a media server says was added, as the household's Media page (#840)
// shows it: each item by its own name and year, an episode or a season by
// its show's, and where its artwork is on that server (a Plex artwork path,
// a Jellyfin item id), never the server's name or address.
export type MediaShelfKind = "movie" | "show" | "episode" | "season" | "album";
export type ShelfItem = {
  id: string;
  kind: MediaShelfKind;
  name: string;
  year: number | null;
  // What's under the name: "S02E10 · Cold Harbor", "Season 2", an album's
  // artist.
  detail: string;
  at: number | null;
  image: string | null;
};
