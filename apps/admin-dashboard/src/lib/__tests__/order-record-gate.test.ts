import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..', '..');

describe('order record gate', () => {
  it('loads through the throwing reader, not the live refresh that keeps the last copy', () => {
    const page = readFileSync(join(SRC, 'components/layout/PageContent.tsx'), 'utf8');
    expect(page).toContain('load: loadOrderRecord');
    expect(page).not.toContain('load: refreshOrder');
  });
});
