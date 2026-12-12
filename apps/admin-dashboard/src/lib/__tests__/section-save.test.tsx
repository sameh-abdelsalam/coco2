// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSectionSaves, type Scope } from '@/lib/section-save';

afterEach(cleanup);

type S = { name: string; phone: string };
const nameOnly: Scope<S> = (from, onto) => ({ ...onto, name: from.name });
const phoneOnly: Scope<S> = (from, onto) => ({ ...onto, phone: from.phone });

const setup = (send: (p: S) => Promise<string | undefined>) =>
  renderHook(() => {
    const saved: S = { name: 'a', phone: '1' };
    const [draft, setDraft] = useState<S>({ name: 'b', phone: '2' });
    const section = useSectionSaves({ saved, draft, setDraft, send });
    return { name: section('name', nameOnly), phone: section('phone', phoneOnly) };
  });

describe('one section save at a time', () => {
  it('two containers pressed in the same moment send only the first', async () => {
    let finish!: () => void;
    const send = vi.fn(() => new Promise<string | undefined>((r) => (finish = () => r(undefined))));
    const { result } = setup(send);
    act(() => {
      result.current.name.onSave();
      result.current.phone.onSave();
    });
    expect(send).toHaveBeenCalledOnce();
    await act(async () => finish());
    act(() => result.current.phone.onSave());
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('a send that throws frees the save buttons again', async () => {
    const send = vi.fn().mockRejectedValue(new Error('network'));
    const { result } = setup(send);
    await act(async () => result.current.name.onSave());
    expect(result.current.name.saving).toBe(false);
    await act(async () => result.current.phone.onSave());
    expect(send).toHaveBeenCalledTimes(2);
  });
});
