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

it('a cleared logo and a cleared amount do not come back', () => {
  const s = () => settingsStore.get('default')!;
  merge({ store: { ...s().store, logo: 'https://x/logo.webp' }, confirmation: { ...s().confirmation, callAbove: 2000 } });
  // The server answers what was saved, without the cleared values.
  merge(JSON.parse(JSON.stringify({ store: { ...s().store, logo: undefined }, confirmation: { ...s().confirmation, callAbove: undefined } })));
  expect([s().store.logo, s().confirmation.callAbove]).toEqual([undefined, undefined]);
});
