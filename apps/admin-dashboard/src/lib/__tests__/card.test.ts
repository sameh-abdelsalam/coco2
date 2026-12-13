import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The card rule (owner, 2026-12-04), checked over the source so it cannot be broken by accident:
 * one card component for the whole dashboard, a green head with an icon, a title and a line, no
 * numbering, and no table in a box inside a card.
 */
const SRC = join(__dirname, '..', '..');
const CARD = join(SRC, 'components', 'ui', 'card.tsx');

/**
 * Every .ts and .tsx file under src, except the card itself and the tests: this test names the very
 * things it forbids, so it must never be one of the files it reads.
 */
function sourceFiles(dir = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.name === '__tests__') continue;
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(entry.name) && path !== CARD) out.push(path);
  }
  return out;
}

const files = sourceFiles();
const read = (f: string) => readFileSync(f, 'utf8');

describe('the one card', () => {
  it('has a green head closed by a dashed green line', () => {
    const card = read(CARD);
    expect(card).toContain('bg-[var(--c-brand-soft)]');
    expect(card).toContain('border-b border-dashed border-[var(--c-brand)]/50');
  });

  it('draws an icon, a title and a description, and never a number', () => {
    const card = read(CARD);
    expect(card).toContain('icon?:');
    expect(card).toContain('title:');
    expect(card).toContain('description?:');
    expect(card).not.toContain('n?: number');
  });

  it('is the only card component: no card is built by hand', () => {
    // The sign-in gate and the loading placeholder are not cards about a job, so they are allowed.
    const allowed = ['auth', 'AuthGate.tsx', 'HomePage.tsx'];
    // A <section> whose class list has a white surface, the card corner and a shadow, in any order,
    // is a hand-built card (toolbars, tab bars and number tiles are divs or navs, not cards).
    const handBuilt = /<section\b[^>]*className="(?=[^"]*\bbg-\[var\(--c-surface\)\])(?=[^"]*\brounded-surface\b)(?=[^"]*\bshadow-xs\b)[^"]*"/;
    const built = files.filter((f) => handBuilt.test(read(f)) && !allowed.some((a) => f.includes(a)));
    expect(built).toEqual([]);
  });

  it('has no numbered card and no leftover of the two old card components', () => {
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toContain('SettingsCard');
      expect(
        s.replace(/<Card[\s\S]*?>/g, (m) => m.replace(/\bn=\{/g, 'REMOVED=')),
        f,
      ).not.toMatch(/<Card[^>]*\bn=\{/);
    }
    // `Step`, the numbered card of the create and edit pages, is gone from the form helpers.
    expect(read(join(SRC, 'components', 'common', 'form.tsx'))).not.toContain('export const Step');
  });

  it('gives every card a line saying what it is for', () => {
    // Up to the first `title=` and 1500 characters past it: enough for a multi-line opening tag.
    for (const f of files) {
      const s = read(f);
      for (const m of s.matchAll(/<Card\s/g)) {
        expect(s.slice(m.index, m.index + 1500).includes('description='), `${f} at ${m.index}`).toBe(true);
      }
    }
  });

  it('never puts a bordered table box inside a card', () => {
    for (const f of files) {
      const s = read(f);
      // Walk the file counting cards open and closed; TABLE_CARD is only wrong while one is open.
      let depth = 0;
      for (let i = 0; i < s.length; i++) {
        if (s.startsWith('<Card', i)) depth++;
        else if (s.startsWith('</Card>', i)) depth--;
        else if (depth > 0 && s.startsWith('className={TABLE_CARD}', i)) {
          throw new Error(`${f} puts a bordered table box (TABLE_CARD) inside a Card; use CardTable.`);
        }
      }
    }
  });
});
