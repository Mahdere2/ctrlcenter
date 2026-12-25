// How a tile sets an app's name: on two lines at most, broken between words.
// A name of one word has nowhere to break, so one too wide for its tile ends in
// an ellipsis: "Jellyfin" left its last letter on a second line in a wide font
// (#1267). Chinese, Japanese, Korean and Thai break without a space.
const BREAKS = /[\s\-/\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

export function nameLines(name: string): string {
  return BREAKS.test(name.trim()) ? "line-clamp-2 break-words" : "block truncate";
}
