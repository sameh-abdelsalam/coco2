import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Settings that are read from the server after the card opens: the local
 * default must never be saved over the real setting, and a late or live
 * re-read must never wipe typing in progress.
 */
const SRC = join(__dirname, '..', '..');
const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

describe('settings drafts survive the server read', () => {
  it('recovery messages stay locked until the server setting is read', () => {
    const s = read('components/abandoned-carts/RecoveryMessagesCard.tsx');
    expect(s).toContain('const locked = !whatsappConnected || !loaded;');
    expect(s.match(/locked={locked}/g)).toHaveLength(3);
    expect(s).toContain('if (!touched.current) setDraft');
  });

  it('the comment rule is not an empty editable form after a failed read', () => {
    const s = read('components/messages/CommentReplyCard.tsx');
    expect(s).toContain('!data && error');
    expect(s).toContain('JSON.stringify(f) === JSON.stringify(saved) ? data : f');
  });

  it('a post rule reload keeps typed edits', () => {
    const s = read('components/messages/PostRepliesCard.tsx');
    expect(s).toContain('prevStart');
    expect(s).not.toContain('useEffect(() => setForm(post.rule ?? NEW_RULE), [post.rule])');
  });
});
