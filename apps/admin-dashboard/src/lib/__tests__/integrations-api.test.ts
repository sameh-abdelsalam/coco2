import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// A saved write followed by a failed re-read is still saved; reporting it as failed invites a retry.
describe('integrations writes', () => {
  it('never lets the re-read after a write fail the write', () => {
    const s = readFileSync(join(__dirname, '..', 'api', 'integrations-api.ts'), 'utf8');
    expect(s).not.toMatch(/await loadIntegrations\(\);\n\s*return/);
    expect(s).toContain('loadIntegrations().catch(() => undefined)');
  });
});
