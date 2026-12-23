import localFont from "next/font/local";

// Every font a theme can pick (lib/fonts.ts) is declared here: next/font is
// analyzed at build time, so a font can't be chosen by id at run time, and
// each call's options must be written out. The faces come from the Fontsource
// packages in node_modules (#412), not from a font service: a build needs no
// network for them, the browser fetches them from this server alone, and the
// content-security policy names no other host. Each is the package's Latin
// file, the variable one where the family has it, and gives a CSS variable;
// the active one is selected by a `font-<id>` class on <html>
// (app/globals.css).
//
// Only the default face is preloaded: preloading every font had each page
// download ~400 KB of faces it never renders (#276). The others are fetched
// only when the page sets text in them, so thirty-six cost someone who keeps
// the default no more than twelve did, but for their @font-face rules in the
// stylesheet (#823).
//
// A family drawn in one weight (Bebas Neue, DM Serif Display, Righteous) says it covers them
// all, so bold text is the face as drawn, not the browser's smeared copy.
//
// scripts/notices.mjs reads this file for the fonts the image ships, and
// scripts/font-specimens.mjs for the file each id is drawn from.

// Sans
const jakarta = localFont({
  src: "../node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2",
  weight: "200 800",
  variable: "--font-jakarta",
});
const atkinson = localFont({
  src: "../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2",
  weight: "200 800",
  variable: "--font-atkinson",
  preload: false,
});
const dmsans = localFont({
  src: "../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
  weight: "100 1000",
  variable: "--font-dmsans",
  preload: false,
});
const figtree = localFont({
  src: "../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  variable: "--font-figtree",
  preload: false,
});
const plex = localFont({
  src: "../node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2",
  weight: "100 700",
  variable: "--font-plex",
  preload: false,
});
const inter = localFont({
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-inter",
  preload: false,
});
const lexend = localFont({
  src: "../node_modules/@fontsource-variable/lexend/files/lexend-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-lexend",
  preload: false,
});
const manrope = localFont({
  src: "../node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
  weight: "200 800",
  variable: "--font-manrope",
  preload: false,
});
const outfit = localFont({
  src: "../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-outfit",
  preload: false,
});
const poppins = localFont({
  src: [
    { path: "../node_modules/@fontsource/poppins/files/poppins-latin-400-normal.woff2", weight: "400" },
    { path: "../node_modules/@fontsource/poppins/files/poppins-latin-500-normal.woff2", weight: "500" },
    { path: "../node_modules/@fontsource/poppins/files/poppins-latin-600-normal.woff2", weight: "600" },
    { path: "../node_modules/@fontsource/poppins/files/poppins-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-poppins",
  preload: false,
});
const publicsans = localFont({
  src: "../node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-publicsans",
  preload: false,
});
const rubik = localFont({
  src: "../node_modules/@fontsource-variable/rubik/files/rubik-latin-wght-normal.woff2",
  weight: "300 900",
  variable: "--font-rubik",
  preload: false,
});
const sourcesans = localFont({
  src: "../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-sourcesans",
  preload: false,
});
const grotesk = localFont({
  src: "../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-grotesk",
  preload: false,
});
const worksans = localFont({
  src: "../node_modules/@fontsource-variable/work-sans/files/work-sans-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-worksans",
  preload: false,
});

// Serif
const crimson = localFont({
  src: "../node_modules/@fontsource-variable/crimson-pro/files/crimson-pro-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-crimson",
  preload: false,
});
const garamond = localFont({
  src: "../node_modules/@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2",
  weight: "400 800",
  variable: "--font-garamond",
  preload: false,
});
const fraunces = localFont({
  src: "../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-fraunces",
  preload: false,
});
const lora = localFont({
  src: "../node_modules/@fontsource-variable/lora/files/lora-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-lora",
  preload: false,
});
const merriweather = localFont({
  src: "../node_modules/@fontsource-variable/merriweather/files/merriweather-latin-wght-normal.woff2",
  weight: "300 900",
  variable: "--font-merriweather",
  preload: false,
});
const playfair = localFont({
  src: "../node_modules/@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-playfair",
  preload: false,
});
const sourceserif = localFont({
  src: "../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-sourceserif",
  preload: false,
});

// Rounded
const comfortaa = localFont({
  src: "../node_modules/@fontsource-variable/comfortaa/files/comfortaa-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-comfortaa",
  preload: false,
});
const fredoka = localFont({
  src: "../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  preload: false,
});
const nunito = localFont({
  src: "../node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2",
  weight: "200 1000",
  variable: "--font-nunito",
  preload: false,
});
const quicksand = localFont({
  src: "../node_modules/@fontsource-variable/quicksand/files/quicksand-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-quicksand",
  preload: false,
});

// Mono
const firacode = localFont({
  src: "../node_modules/@fontsource-variable/fira-code/files/fira-code-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-firacode",
  preload: false,
});
const plexmono = localFont({
  src: [
    { path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", weight: "400" },
    { path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2", weight: "500" },
    { path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2", weight: "600" },
    { path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-plexmono",
  preload: false,
});
const jetbrains = localFont({
  src: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  variable: "--font-jetbrains",
  preload: false,
});
const sourcecode = localFont({
  src: "../node_modules/@fontsource-variable/source-code-pro/files/source-code-pro-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-sourcecode",
  preload: false,
});
const spacemono = localFont({
  src: [
    { path: "../node_modules/@fontsource/space-mono/files/space-mono-latin-400-normal.woff2", weight: "400" },
    { path: "../node_modules/@fontsource/space-mono/files/space-mono-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-spacemono",
  preload: false,
});

// Display
const bebas = localFont({
  src: "../node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2",
  weight: "100 900",
  variable: "--font-bebas",
  preload: false,
});
const dmserif = localFont({
  src: "../node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2",
  weight: "100 900",
  variable: "--font-dmserif",
  preload: false,
});
const orbitron = localFont({
  src: "../node_modules/@fontsource-variable/orbitron/files/orbitron-latin-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-orbitron",
  preload: false,
});
const oswald = localFont({
  src: "../node_modules/@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2",
  weight: "200 700",
  variable: "--font-oswald",
  preload: false,
});
const righteous = localFont({
  src: "../node_modules/@fontsource/righteous/files/righteous-latin-400-normal.woff2",
  weight: "100 900",
  variable: "--font-righteous",
  preload: false,
});

// The classes that define every font's variable, for <html>.
export const fontVariables = [
  jakarta,
  atkinson,
  dmsans,
  figtree,
  plex,
  inter,
  lexend,
  manrope,
  outfit,
  poppins,
  publicsans,
  rubik,
  sourcesans,
  grotesk,
  worksans,
  crimson,
  garamond,
  fraunces,
  lora,
  merriweather,
  playfair,
  sourceserif,
  comfortaa,
  fredoka,
  nunito,
  quicksand,
  firacode,
  plexmono,
  jetbrains,
  sourcecode,
  spacemono,
  bebas,
  dmserif,
  orbitron,
  oswald,
  righteous,
]
  .map((f) => f.variable)
  .join(" ");
