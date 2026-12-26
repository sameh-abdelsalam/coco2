import { expect, it } from 'vitest';
import { merge } from '@/lib/api/settings-api';
import { settingsStore, type StoreSettings } from '@/lib/settings-store';

it('a cleared hour of the day stays cleared, and an answer without the section keeps it', () => {
  const conf = settingsStore.get('default')!.confirmation;
  const at = () => settingsStore.get('default')!.confirmation.autoCancelAt;
  merge({ confirmation: { ...conf, autoCancelHours: 48, autoCancelAt: 16 } });
  merge({ setup: {} as StoreSettings['setup'] });
  expect(at()).toBe(16);
  merge({ confirmation: { ...conf, autoCancelHours: 48 } });
  expect(at()).toBeUndefined();
});
