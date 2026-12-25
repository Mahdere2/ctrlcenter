// How light an icon is at its darkest and at its lightest, and the filter that
// stretches it to go from black to white (#1381). An icon drawn in two tones
// of one color (components/IconTones.tsx) takes them by how light each part
// is: Hacker News's letter is black on an orange halfway up, so it came out in
// two tones half as far apart as they are, and Reddit's face the same from the
// other end. Stretched, an icon's darkest part has one tone and its lightest
// the other, whatever its colors.

// The share of a picture that can be darker or lighter than its range: a
// letter is a tenth of its square, and a soft edge or a glint much less.
const STRAY = 0.03;
// An icon of about one color stays about one tone, and no difference is made
// more than this many times what it was.
const LEAST = 0.12;
const MOST = 2.6;

// Read from its points, as a canvas has them (red, green, blue, opacity).
export function toneRange(px: ArrayLike<number>): [number, number] | null {
  const by = new Float64Array(101);
  let all = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const seen = px[i + 3] / 255;
    if (seen < 0.5) continue;
    by[Math.round((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 2.55)] += seen;
    all += seen;
  }
  if (all === 0) return null;
  const from = (step: 1 | -1) => {
    let passed = 0;
    for (let l = step === 1 ? 0 : 100; ; l += step) {
      passed += by[l];
      if (passed > all * STRAY) return l / 100;
    }
  };
  return [from(1), from(-1)];
}

// CSS's own functions, since a filter of the page's can't take a value from
// the icon it's on: lightness times `brightness`, then away from the middle by
// `contrast`, which has the darkest at 0 and the lightest at 1.
export function stretch([low, high]: [number, number]): string | undefined {
  const wide = high - low;
  if (wide < LEAST) return undefined;
  const times = Math.min(1 / wide, MOST);
  // Short of the whole way, it stays about as light as it was.
  const start = Math.min(Math.max(0, low - (wide * times - wide) / 2), 1 - wide * times);
  const contrast = 1 + 2 * (low * times - start);
  if (times < 1.02) return undefined;
  return `grayscale(1) brightness(${round(times / contrast)}) contrast(${round(contrast)})`;
}

const round = (n: number) => Number(n.toFixed(3));
