import { STATE_WORDS, type State } from "@/lib/status-style";

// A state in a word, in its color (#833): the pill of the pill style, and
// what every other mark but a dot has beside it when an app isn't simply up,
// so that color is never the only sign. `tag` puts it on the top edge of the
// card it's in, over the border, where it takes no room from what's in it.
export default function StateWord({ state, tag = false }: { state: State; tag?: boolean }) {
  return (
    <span aria-hidden className={`state-word state-is-${state} ${tag ? "state-word-tag" : ""}`}>
      {STATE_WORDS[state]}
    </span>
  );
}
