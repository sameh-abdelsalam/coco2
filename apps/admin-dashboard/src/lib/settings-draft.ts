import { useState } from 'react';
import { useCollection } from '@/lib/collection';
import { settingsStore, type StoreSettings as Settings } from '@/lib/settings-store';
import { saveSettings } from '@/lib/api/settings-api';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { useSectionSaves, type SectionOf } from '@/lib/section-save';
import { notify } from '@/lib/notify';

/**
 * The store settings as one page edits them: a draft of the saved settings, the errors on screen,
 * and one save per container (owner, 2026-12-04). Used by the settings page and the ads pages.
 */
export function useSettingsDraft() {
  const [list] = useCollection(settingsStore);
  const saved = list[0];
  const [draft, setDraft] = useState<Settings>(() => structuredClone(saved));
  // When the saved settings change (a reload after the live stream reconnects), an untouched draft
  // follows them; otherwise a later save would write the stale copy over the newer settings.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (JSON.stringify(draft) === JSON.stringify(base)) setDraft(structuredClone(saved));
  }
  const [errors, setErrors] = useState<FieldErrors>({});

  /** Shows the errors of one container and answers whether its save may go on. */
  const show = (e: FieldErrors) => {
    setErrors(e);
    if (!Object.keys(e).length) return true;
    scrollToFirstError();
    return false;
  };

  /**
   * One save per container: the merchant presses the button next to what they changed, and it
   * sends the saved settings with only that container's own fields from the draft.
   */
  const sectionSave = useSectionSaves<Settings>({
    saved,
    draft,
    setDraft,
    send: async (payload, scope) => {
      const failed = await saveSettings(payload);
      if (failed) {
        notify.error('تعذّر حفظ الإعدادات', { description: failed });
        return failed;
      }
      // The draft takes the server's answer (it masks tracking tokens) for this container's fields
      // only, so an edit left open in another container stays on the screen.
      setDraft((d) => scope(structuredClone(settingsStore.get('default')!), d));
      notify.success('تم حفظ الإعدادات');
      return undefined;
    },
  });

  /** A container whose fields sit in more than one group (the trusted customer: `confirmation` and `orderFlow`). */
  const partsOf = (id: string, parts: { [G in keyof Settings]?: (keyof Settings[G])[] }, validate?: () => boolean) =>
    sectionSave(
      id,
      (from, onto) => {
        const next = { ...onto } as Record<string, unknown>;
        for (const [group, keys] of Object.entries(parts)) {
          const source = from[group as keyof Settings] as unknown as Record<string, unknown>;
          next[group] = { ...(next[group] as object), ...Object.fromEntries((keys as string[]).map((k) => [k, source[k]])) };
        }
        return next as unknown as Settings;
      },
      validate,
    );

  /** A container inside one group of the settings (`store`, `tracking`, `orderFlow`, `confirmation`). */
  const partOf =
    <G extends keyof Settings>(group: G): SectionOf<Settings[G]> =>
    (id, keys, validate) =>
      partsOf(`${group}:${id}`, { [group]: keys } as Parameters<typeof partsOf>[1], validate);

  return { saved, draft, setDraft, errors, show, partOf, partsOf };
}
