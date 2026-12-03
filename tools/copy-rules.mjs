// Copy rules from CLAUDE.md section 2, checked in CI over every web app's source (strict: any hit
// fails). Run: node tools/copy-rules.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Paths are from the repository root, wherever the script is started from (CI runs it in each app).
process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const ROOTS = ['apps/admin-dashboard/src', 'apps/storefront/src', 'apps/landing-site/src'];
const EXT = /\.(tsx?|css|html)$/;
const RULES = [
  { name: 'the word فلوس (say المبلغ / المبالغ)', re: /فلوس/ },
  {
    name: 'Arabic-Indic digits in copy (digits are always 0-9)', // Comments, tests and the digit converters themselves may show Arabic-Indic digits.
    re: /[٠-٩]/,
    skipLine: /latinDigits|ARABIC_DIGITS|٠١٢٣٤٥٦٧٨٩|\[٠-٩\]|^\s*(\/\/|\/\*|\*)|\.(test|check)\.ts$/,
  },
  // Pictures shown as emoji; plain text marks such as a star are not emoji.
  { name: 'emoji', re: /\p{Emoji_Presentation}/u },
  { name: 'the dropped domain kokoorders.online', re: /kokoorders\.online/i },
  { name: 'the platform name spelled other than CoCo Orders', re: /\b(Coco|COCO|coco) Orders\b|كوكو أوردرز/ },
  // Text on the lime fill is black, never white (owner, 2026-12-04: white on lime can't be read).
  { name: 'white text on the lime fill (use text-black)', re: /bg-\[#C9E825\](?!\/)[^'"`]*\btext-white\b|\btext-white\b[^'"`]*bg-\[#C9E825\](?!\/)/i },
];

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (EXT.test(name)) files.push(p);
  }
};
ROOTS.forEach(walk);

let hits = 0;
for (const file of files) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const rule of RULES) {
        if (rule.re.test(line) && !(rule.skipLine && rule.skipLine.test(line + file))) {
          hits++;
          console.log(`${file}:${i + 1}: ${rule.name}`);
        }
      }
    });
}
// The tatweel rule lives in three copies that must stay the same (CLAUDE.md section 2).
const TATWEEL = ['apps/admin-dashboard/src/lib/tatweel.ts', 'apps/storefront/src/utils/tatweel.ts', 'apps/landing-site/src/tatweel.ts'];
const first = readFileSync(TATWEEL[0], 'utf8');
for (const other of TATWEEL.slice(1)) {
  if (readFileSync(other, 'utf8') !== first) {
    hits++;
    console.log(`${other}: differs from ${TATWEEL[0]} (change all three together)`);
  }
}

console.log(hits ? `copy rules: ${hits} problem(s)` : `copy rules: ${files.length} files clean`);
process.exit(hits ? 1 : 0);
