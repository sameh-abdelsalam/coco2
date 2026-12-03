// The visual rules from CLAUDE.md section 3, checked in CI over the dashboard and the intro site
// (strict: any hit fails). The store is left out on purpose: it is the merchant's own theme and a
// platform repaint never touches its colours (owner, 2026-12-04).
// Run: node tools/look-rules.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Paths are from the repository root, wherever the script is started from (CI runs it in each app).
process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const ROOTS = ['apps/admin-dashboard/src', 'apps/landing-site/src'];
// Each app's entry page sits above `src` and paints the first colours the browser sees, so it is
// checked too (a stray colour there was how the blue trial first leaked through).
const PAGES = ['apps/admin-dashboard/index.html', 'apps/landing-site/index.html'];
const EXT = /\.(tsx?|css|html)$/;

// Every colour the platform may paint with. Lower case; the check is case-insensitive.
const PALETTE = new Set([
  '#ffffff', // page and surfaces
  '#000000', // every text and icon
  '#1db954', // brand green
  '#1ed760', // hover fills, accent on black, inset markers
  '#0f7a38', // the line under a container, borders of anything green, green text
  '#d4d4d4', // lines
  '#f2f2f2', // soft panels, table heads, chosen rows
  '#c62828', // danger
  '#a61f1f', // danger hover
  '#fdeded', // danger soft
  '#b86e00', // attention
  '#7a4a00', // attention text
  '#fff3dc', // attention soft
  '#e7b45c', // attention line
  '#fff3dc', // attention soft
  '#ffebc4', // attention soft, the deeper step
]);

// Colours that belong to someone else and are never mapped onto the palette.
const FOREIGN = new Set([
  '#25d366', // the official WhatsApp green (CLAUDE.md section 2)
  '#1434cb', // Visa
  '#eb001b', // Mastercard
  '#f79e1b', // Mastercard
  '#e57e25', // a payment brand on the intro site
  '#006a4e', // a payment brand on the intro site
  '#6a1b9a', // a payment brand on the intro site
  '#1877f2', // Facebook
  '#0866ff', // Facebook, the newer blue
  '#0081fb', // Meta
  '#e4405f', // Instagram
  '#fffc00', // Snapchat
  '#d9a900', // Snapchat, readable on white
  '#ffcc00', // TikTok
  '#34a853', // Google
  '#4285f4', // Google
  '#ea4335', // Google
  '#4b1e78', // an integration's own tile
  '#dcf8c6', // the WhatsApp chat bubble in the message preview
  '#ece5dd', // the WhatsApp chat background in the message preview
  '#1a0dab', // the link blue of the Google result preview (product SEO step)
  '#4d5156', // the snippet grey of the Google result preview (product SEO step)
]);

const RULES = [
  {
    name: 'a colour outside the palette (CLAUDE.md section 3)',
    re: /#[0-9A-Fa-f]{6}\b/g,
    bad: (hit) => !PALETTE.has(hit.toLowerCase()) && !FOREIGN.has(hit.toLowerCase()),
  },
  {
    name: 'white text on the brand green (it is too faint to read: use black)',
    re: /bg-\[#1DB954\][^"'`]*text-white/gi,
  },
  {
    name: 'a hand-written radius (use the radius tokens)',
    re: /rounded-\[\d+px\]/g,
  },
  {
    // `shadow-[inset_...]` is a marker, and `shadow-[0_0_0_...]` is a ring: neither is a shadow.
    name: 'a hand-written shadow (the one light shadow comes from index.css)',
    re: /shadow-\[(?!inset|0_0_0)[^\]]+\]/g,
  },
];

const files = [...PAGES];
for (const root of ROOTS) walk(root);

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (EXT.test(entry)) files.push(path);
  }
}

let problems = 0;
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  // A comment explains the rules themselves, so it may name any colour. Block comments are
  // followed across lines, since the palette itself is written out in one.
  let inBlock = false;
  lines.forEach((line, i) => {
    const wasInBlock = inBlock;
    const opens = (line.match(/\/\*/g) ?? []).length + (line.match(/<!--/g) ?? []).length;
    const closes = (line.match(/\*\//g) ?? []).length + (line.match(/-->/g) ?? []).length;
    if (opens > closes) inBlock = true;
    else if (closes > opens) inBlock = false;
    if (wasInBlock || opens > 0 || /^\s*(\/\/|\*)/.test(line)) return;
    for (const rule of RULES) {
      for (const hit of line.match(rule.re) ?? []) {
        if (rule.bad && !rule.bad(hit)) continue;
        console.log(`${file}:${i + 1}: ${rule.name}: ${hit}`);
        problems += 1;
      }
    }
  });
}

console.log(problems ? `look rules: ${problems} problem(s)` : `look rules: ${files.length} files clean`);
process.exit(problems ? 1 : 0);
