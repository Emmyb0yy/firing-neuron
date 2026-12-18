// Register the page's fonts with @napi-rs/canvas so the video matches the page.
// Skia picks the wrong face when several weights share one family name, so
// each face gets its own name here and fontHook maps the page's font requests
// onto those names.
import { GlobalFonts } from '@napi-rs/canvas';
import path from 'path';
import { fileURLToPath } from 'url';
import { fontHook } from '../js/instruments.js';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fonts');
const FACES = [
  ['InstrumentSerif-Regular.ttf', 'NodeSerif'], ['InstrumentSerif-Italic.ttf', 'NodeSerifI'],
  ['PlexSansCond-400.ttf', 'NodeSans400'], ['PlexSansCond-600.ttf', 'NodeSans600'],
  ['PlexMono-400.ttf', 'NodeMono400'], ['PlexMono-600.ttf', 'NodeMono600'],
];
export function mapFont(fam, weight = 400, italic = false) {
  const bold = weight >= 550;
  if (/Instrument/.test(fam)) return italic ? '"NodeSerifI"' : '"NodeSerif"';
  if (/Mono/.test(fam)) return bold ? '"NodeMono600"' : '"NodeMono400"';
  if (/Plex Sans/.test(fam)) return bold ? '"NodeSans600"' : '"NodeSans400"';
  return fam;
}
export function registerFonts() {
  const ok = FACES.map(([f, fam]) => GlobalFonts.registerFromPath(path.join(dir, f), fam));
  fontHook.map = mapFont;
  return ok.every(Boolean);
}
