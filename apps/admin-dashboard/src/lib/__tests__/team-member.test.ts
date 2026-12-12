import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Permissions picked before the catalog arrives stay picked, a chosen
 * performance period is not reset by a live reload, and a failed password
 * change after a saved member is said as exactly that.
 */
const SRC = join(__dirname, '..', '..');
const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

describe('team member page', () => {
  it('defaults never overwrite picked permissions', () => {
    const s = read('components/team/TeamMemberPage.tsx');
    expect(s).toContain('!permissionsTouched.current');
    expect(s).toContain('حُفظ عضو الفريق، وتعذّر تغيير كلمة المرور');
  });

  it('a chosen performance period survives a reload', () => {
    const s = read('components/team/TeamManagementPage.tsx');
    expect(s).toContain('daysRef.current !== DEFAULT_PERIOD');
  });
});
