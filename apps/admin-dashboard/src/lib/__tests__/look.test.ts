// The visual rules of CLAUDE.md section 3, checked over the source itself: they are rules about
// how files are written, so they are read from the files, not rendered. `tools/look-rules.mjs`
// does the same sweep in CI; these tests hold the few rules that live in one file each.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

describe('the platform name', () => {
  const source = read('components/common/brand-logo.tsx');

  it('is written out, never an image (owner, 2026-12-04)', () => {
    expect(source).not.toMatch(/<img|logo\.png/);
    expect(source).toContain('CoCo');
    expect(source).toContain('Orders');
  });

  it('keeps its own face through the brand-wordmark rule', () => {
    expect(source).toContain('brand-wordmark');
  });

  it('is green then black, never the Arabic spelling', () => {
    expect(source).toContain('#1DB954');
    expect(source).toContain('#000000');
    expect(source).not.toMatch(/كوكو/);
  });
});

describe('index.css', () => {
  const css = read('index.css');

  it('maps the whole shadow scale onto the one light shadow', () => {
    for (const name of ['--shadow-2xs', '--shadow-xs', '--shadow-sm', '--shadow-md', '--shadow-lg', '--shadow-xl', '--shadow-2xl']) {
      expect(css).toContain(`${name}: 0 2px 4px rgb(0 0 0 / 0.08)`);
    }
  });

  it('gives the wordmark Liberation Sans ahead of the app font', () => {
    expect(css).toMatch(/\.brand-wordmark[^}]*font-family:\s*'Arimo',\s*'Liberation Sans'/s);
  });

  it('draws a dark green line under containers and one light shadow', () => {
    expect(css).toContain('border-bottom-color: #0f7a38');
    expect(css).toContain('0 8px 20px rgb(0 0 0 / 0.12)');
  });

  it('never lets a marker be wiped out by the button shadow', () => {
    // Every selector of the two look rules excludes anything whose box-shadow IS its marker.
    const rules = css.slice(css.indexOf('A solid line under every container'));
    const selectors = rules.split('{')[0] + rules.split('}')[1].split('{')[0];
    for (const line of selectors.split(',')) {
      if (!line.includes('[class*=')) continue;
      expect(line).toContain(":not([class*='shadow-[inset']");
    }
  });

  it('forces black text and icons on the brand green', () => {
    expect(css).toMatch(/bg-\[#1DB954[^}]*color:\s*#000000/s);
  });
});

describe('floating bars and buttons', () => {
  const source = read('components/ui/floating-bar.ts');

  it('paints the bar green with a dark green border', () => {
    expect(source).toContain('bg-[#1DB954]');
    expect(source).toContain('border-[#0F7A38]');
  });

  it('never puts white text on a green fill', () => {
    for (const line of source.split('\n')) {
      if (line.includes('bg-[#1DB954]')) expect(line).not.toContain('text-white');
    }
  });
});

describe('floating windows', () => {
  it('dim the page with a neutral blur, never a coloured veil', () => {
    const overlay = read('components/common/ApprovalPrompt.tsx');
    expect(overlay).toContain('bg-black/20');
    expect(overlay).toContain('backdrop-blur-md');
    expect(overlay).not.toMatch(/bg-\[#1ED760\]\/\d/);
  });
});
