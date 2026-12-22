/**
 * The page a phone with no connection sees instead of the browser's error (ADR 0035 §2.7): the window with its shutter
 * down, plain words in the language the person chose, and a way back that takes itself the moment the connection does.
 * It says what is true while the person is away — the USDT of a deal stays locked — and promises nothing else: a deal's
 * clock does not stop for a phone that is offline.
 *
 * The service worker holds it whole (`service-worker.ts`), so it is drawn in lines and asks for no picture. Its letters
 * are the site's where the phone still has them from an earlier page, and the phone's own where it does not.
 */

import { createHash } from 'node:crypto';
import { strip } from '../app/(public)/_landing/led/font.ts';
import { RIB, SHADE } from '../components/door/ribs.ts';
import { MARK, MARK_INK } from '../components/window/mark.ts';
import { OFFLINE_WORDS, type OfflineWords } from '../content/window/offline.ts';
import { HTML_LANG, LANG_COOKIE } from '../i18n/lang.ts';

/** The site's letters, by the addresses its pages have them at. */
export interface OfflineFonts {
  readonly latin: string;
  readonly devanagari: string;
}

/** Where the page asks whether the connection is back: liveness, which reads nothing. */
export const ONLINE_PROBE_PATH = '/api/health/live';

const said = (lang: 'hi' | 'hg') => ({ lang: HTML_LANG[lang], ...OFFLINE_WORDS[lang] });

/**
 * The page's only script: its words in the language the person chose, and back to the page asked for as soon as the
 * connection is — when the phone says so, or when the probe answers, asked a little less often each time — and at once
 * on "Try again".
 */
export const OFFLINE_SCRIPT = [
  '(function(){',
  'var at=function(id){return document.getElementById(id);};',
  `var words=${JSON.stringify({ hi: said('hi'), hg: said('hg') })};`,
  `var kept=document.cookie.match(/(?:^|; )${LANG_COOKIE}=(hi|hg)(?:;|$)/);`,
  'if(kept){var w=words[kept[1]];document.documentElement.lang=w.lang;',
  "['heading','body','key','waiting'].forEach(function(k){at(k).textContent=w[k];});}",
  'var again=function(){location.reload();};',
  "at('key').addEventListener('click',again);",
  "addEventListener('online',again);",
  'var wait=3000;',
  'var probe=function(){',
  `fetch(${JSON.stringify(ONLINE_PROBE_PATH)},{cache:'no-store'}).then(function(r){if(r.ok){again();}else{later();}},later);`,
  '};',
  'var later=function(){setTimeout(probe,wait);wait=Math.min(wait*2,30000);};',
  'later();',
  '})();',
].join('');

/** The hash a Content-Security-Policy names the page's script by. */
export function offlineScriptHash(): string {
  return `sha256-${createHash('sha256').update(OFFLINE_SCRIPT, 'utf8').digest('base64')}`;
}

/**
 * The page's own policy. It is made by the worker, not the server, so it carries its own: its one script by hash, its
 * own styles, the site's letters and the probe — nothing else, anywhere.
 */
export function offlineContentSecurityPolicy(): string {
  return [
    "default-src 'none'",
    `script-src '${offlineScriptHash()}'`,
    "style-src 'unsafe-inline'",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** INRP2P's mark in the colour of the words beside it. */
function mark(ink: (typeof MARK_INK)[keyof typeof MARK_INK], transform = ''): string {
  const { ring, spokes, nodes, hub, rupee, rupeeAt } = MARK;
  return (
    `<g stroke="currentColor" fill="none"${transform ? ` transform="${transform}"` : ''}>` +
    `<path stroke-width="${ink.ring}" d="${ring}"/><path stroke-width="${ink.spokes}" stroke-linecap="round" d="${spokes}"/>` +
    `<g fill="currentColor" stroke="none">${nodes.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${ink.node}"/>`).join('')}</g>` +
    `<circle cx="${hub.cx}" cy="${hub.cy}" r="${hub.r}" stroke-width="${ink.hub}"/>` +
    `<path stroke-width="${ink.rupee}" stroke-linecap="round" stroke-linejoin="round" transform="${rupeeAt}" d="${rupee}"/></g>`
  );
}

/** A word in the robot's own dots, its left top corner at 0, one unit a dot. */
function lights(word: string): { readonly d: string; readonly cols: number } {
  const rows = strip(word);
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') d += `M${x + 0.5} ${y + 0.5}h0`;
  });
  return { d, cols: Math.max(...rows.map((r) => r.lastIndexOf('#') + 1)) };
}

/** The window as `Closed` shows it, in lines: the lights over it, the frame, its shutter on the counter, and the slip's top edge. */
function shutWindow(): string {
  const { d, cols } = lights('OFFLINE');
  const dot = 3.2;
  const stops = (all: readonly (readonly [number, number])[], ink: string) => all.map(([at, dark]) => `<stop offset="${at}" stop-color="${ink}" stop-opacity="${Number(dark.toFixed(3))}"/>`).join('');
  const light = [
    ['#ff703a', 0.13, 3.6],
    ['#ff703a', 0.34, 1.9],
    ['#ff8a5c', 1, 0.98],
    ['#ffd6be', 0.92, 0.62],
  ] as const;
  return (
    '<svg class="window" viewBox="0 0 390 245" aria-hidden="true" focusable="false"><defs>' +
    '<clipPath id="h"><path d="M70 223V100C70 85 73 74 80 62H310C317 74 320 85 320 100V223Z"/></clipPath>' +
    `<linearGradient id="r" gradientUnits="userSpaceOnUse" x1="0" y1="201" x2="0" y2="211.9" spreadMethod="repeat">${stops(RIB.map((dark, i) => [i / (RIB.length - 1), dark * 1.25] as const), '#1c0f04')}</linearGradient>` +
    `<linearGradient id="e">${stops(SHADE, '#3a1700')}</linearGradient>` +
    '<linearGradient id="f"><stop offset="0" stop-color="#ff8a5e"/><stop offset=".07" stop-color="#ee4d17"/><stop offset=".2" stop-color="#e8420c"/><stop offset=".86" stop-color="#e8420c"/><stop offset="1" stop-color="#c93305"/></linearGradient>' +
    '<linearGradient id="l" x2="0" y2="1"><stop offset=".226" stop-color="#ff743f"/><stop offset=".327" stop-color="#e94d1b"/><stop offset=".4" stop-color="#e5430f"/><stop offset=".587" stop-color="#e5430f"/><stop offset=".66" stop-color="#a02c08"/><stop offset=".66" stop-color="#8c2200" stop-opacity=".36"/><stop offset="1" stop-color="#8c2200" stop-opacity="0"/></linearGradient>' +
    '</defs>' +
    '<path fill="url(#l)" d="M-3000 220H3390V326H-3000Z"/>' +
    '<g clip-path="url(#h)"><path fill="#efe6d6" d="M60 50H330V225H60Z"/>' +
    `<g color="#d8401a" opacity=".93">${mark(MARK_INK.heavy, 'translate(195 118) scale(.207) translate(-256 -250)')}` +
    '<text x="195" y="188" font-size="31" text-anchor="middle" fill="currentColor">INRP2P</text></g>' +
    '<path fill="url(#r)" d="M60 50H330V225H60Z"/><path fill="url(#e)" d="M70 50H320V225H70Z"/><rect x="171" y="212" width="48" height="11" rx="5.5" fill="#17120e"/></g>' +
    '<path fill="url(#f)" d="M41.500 222V114C41.500 88 47 72 57 58H82C74 72 71 85 71 100V222Z"/>' +
    '<path fill="url(#f)" d="M348.500 222V114C348.500 88 343 72 333 58H308C316 72 319 85 319 100V222Z"/>' +
    '<path fill="#fffdf8" d="M18 215.500H372L390 235V246H0V235Z"/><path fill="#17120e" opacity=".06" d="M0 235H390V242H0Z"/>' +
    '<rect x="20" y="17.500" width="350" height="56" rx="15" fill="#5a1700" opacity=".28"/><rect x="20" y="16" width="350" height="56" rx="15" fill="#1d1815"/><rect x="25" y="21" width="340" height="46" rx="10" fill="#0a0706"/>' +
    `<g transform="translate(${(195 - (cols * dot) / 2).toFixed(1)} ${(44 - (7 * dot) / 2).toFixed(1)}) scale(${dot})" fill="none" stroke-linecap="round">` +
    light.map(([ink, opacity, wide]) => `<path stroke="${ink}" stroke-opacity="${opacity}" stroke-width="${wide}" d="${d}"/>`).join('') +
    '</g></svg>'
  );
}

const STYLE = (fonts: OfflineFonts): string => `
@font-face{font-family:Anek;src:url(${fonts.latin}) format('woff2');font-weight:400 800;font-stretch:75% 125%}
@font-face{font-family:Anek;src:url(${fonts.devanagari}) format('woff2');font-weight:450 800;unicode-range:U+0900-097F,U+200C-200D}
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100svh;overflow-x:clip;padding:env(safe-area-inset-top) 0 40px;background:#f04e23;color:#17120e;font:400 18px/1.4 Anek,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
header{display:flex;height:54px;align-items:center;gap:8px;padding-left:12px;color:#fff;font-size:19px;font-weight:800;font-stretch:112%}
header svg{width:34px;height:34px}
main{max-width:552px;margin:0 auto}
.window{display:block;width:100%;height:auto;overflow:visible;font-weight:800;font-stretch:125%;letter-spacing:-.01em}
section{position:relative;margin-top:-1px;padding:18px 22px 24px;background:#fffdf8}
section::after{content:"";position:absolute;inset:calc(100% - 1px) 0 auto;height:10px;background:inherit;-webkit-mask:conic-gradient(from -45deg at 50% 100%,#000 90deg,#0000 0) 50% 0/18px 100% repeat-x;mask:conic-gradient(from -45deg at 50% 100%,#000 90deg,#0000 0) 50% 0/18px 100% repeat-x}
h1{margin:0;font-size:36px;font-weight:800;font-stretch:88%;letter-spacing:-.02em;line-height:1.04;text-wrap:balance}
h1:lang(hi){letter-spacing:0;line-height:1.2}
p{margin:13px 0 0;color:#40372f;text-wrap:pretty}
button{display:block;width:100%;min-height:62px;margin-top:21px;padding:8px 18px;border:0;border-radius:17px;background:#17120e;box-shadow:0 4px 0 #000,0 12px 18px -8px rgb(60 18 0/.5);color:#fff;font:inherit;font-size:20px;font-weight:700;cursor:pointer}
button:active{box-shadow:0 1px 0 #000;transform:translateY(3px)}
button:focus-visible{outline:3px solid #ffc53d;outline-offset:3px}
.waiting{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:19px;color:#6b5f54;font-size:16px}
.waiting::before{content:"";width:10px;height:10px;flex:none;border-radius:50%;background:#f04e23}
@media (min-width:640px){header{padding-left:22px}section{padding:22px 34px 30px}h1{font-size:49px}}
@media (min-width:1024px){header{position:absolute;top:20px;left:max(28px,50vw - 664px);padding:0;font-size:24px}header svg{width:38px;height:38px}main{padding-top:clamp(0px,33svh - 250px,90px)}}
`.trim();

export function offlinePage(fonts: OfflineFonts): string {
  const x: OfflineWords = OFFLINE_WORDS.en;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f04e23">
<title>Offline — INRP2P Exchange</title>
<style>
${STYLE(fonts)}
</style></head>
<body><header><svg viewBox="80 74 352 352" aria-hidden="true" focusable="false">${mark(MARK_INK.heavy)}</svg>INRP2P</header>
<main>${shutWindow()}
<section>
<h1 id="heading">${x.heading}</h1>
<p id="body">${x.body}</p>
<button type="button" id="key">${x.key}</button>
<p class="waiting" role="status"><span id="waiting">${x.waiting}</span></p>
</section></main><script>${OFFLINE_SCRIPT}</script></body></html>`;
}
