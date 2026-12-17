// What a media server says was added, as the household's Media page (#840)
// shows it: each item by its own name and year, an episode or a season by
// its show's, and where its artwork is on that server (a Plex artwork path,
// a Jellyfin item id), never the server's name or address.
// What there is to watch: never music, photos or home videos.
export type MediaShelfKind = "movie" | "show" | "episode" | "season";
export type ShelfItem = {
  id: string;
  kind: MediaShelfKind;
  name: string;
  year: number | null;
  // What's under the name: "S02E10 · Cold Harbor", "Season 2".
  detail: string;
  at: number | null;
  image: string | null;
};
