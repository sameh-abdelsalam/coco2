// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { session, api } = vi.hoisted(() => ({ session: { role: 'owner' }, api: vi.fn() }));
vi.mock('@/lib/api/session', () => ({ currentUser: () => session }));
vi.mock('@/lib/api/client', () => ({ api, errorMessage: (e: Error) => e.message }));
vi.mock('@/components/setup/setup-content', () => ({ STEP_CONTENT: new Proxy({}, { get: (_, step) => () => <p>محتوى {String(step)}</p> }) }));

import { BottomBarsHost } from '@/components/layout/BottomBars';
import { SetupButton, useSetupFirst } from '@/components/setup/SetupButton';
import { SetupPage } from '@/components/setup/SetupPage';
import { integrationsStore, type Integration } from '@/lib/integrations-store';
import { settingsStore } from '@/lib/settings-store';
import { setupLeft, SETUP_STEPS } from '@/lib/setup';
import { useUnsaved } from '@/lib/unsaved';

const fresh = structuredClone(settingsStore.get('default')!);
const app = (o: Partial<Integration>) => ({ ...integrationsStore.get('cod')!, installed: true, enabled: true, settings: {}, ...o });
const left = (apps: Integration[], products: { status: 'published' | 'draft' }[] = [], store: Partial<typeof fresh.store> = {}) =>
  setupLeft({ settings: { ...fresh, store: { ...fresh.store, ...store } }, products: products as never, apps });

beforeEach(() => {
  session.role = 'owner';
  settingsStore.update('default', () => structuredClone(fresh));
  api.mockReset().mockImplementation(async (_m: string, _p: string, body: { setup: unknown }) => ({ data: { setup: body.setup } }));
});
afterEach(cleanup);

it('measures the needed steps from the store, by the rules of the checkout', () => {
  expect(left([])).toEqual(SETUP_STEPS);
  expect(left([app({})])).not.toContain('payments');
  expect(left([app({ enabled: false })])).toContain('payments');
  expect(left([app({ id: 'instapay' })])).toContain('payments'); // no account to transfer to
  expect(left([app({ id: 'instapay', settings: { accounts: ['a@instapay'] } })])).not.toContain('payments');
  const company = (rate: object) => app({ id: 'co_1', kind: 'shipping', settings: { rates: { القاهرة: rate } } as never });
  expect(left([company({ ships: true, price: 50 })])).not.toContain('shipping');
  expect(left([company({ ships: true, price: null })])).toContain('shipping');
  expect(left([company({ ships: false, price: 50 })])).toContain('shipping');
  expect(left([], [{ status: 'draft' }])).toContain('products');
  expect(left([], [{ status: 'published' }])).not.toContain('products');
  expect(left([], [], { whatsapp: '01012345678' })).not.toContain('store');
});

const Where = () => <output>{useLocation().pathname}</output>;
const at = () => screen.getByRole('status').textContent;
function Shell({ step, dirty = false }: { step?: string; dirty?: boolean }) {
  useUnsaved(dirty);
  return <SetupPage step={step} />;
}
const open = (path: string, page: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      {page}
      <Where />
    </MemoryRouter>,
  );

it('going on marks an optional step done; a needed one stays until the store has it', async () => {
  open('/setup/carts', <Shell step="carts" />);
  expect(screen.getByText('محتوى carts')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'التالي' }));
  await waitFor(() => expect(at()).toBe('/setup/design'));
  expect(api).toHaveBeenCalledWith('PUT', '/admin/settings', { setup: { reviewed: ['carts'], hidden: false } });

  cleanup();
  open('/setup/products', <Shell step="products" />);
  fireEvent.click(screen.getByRole('button', { name: /لاحقًا/ }));
  await waitFor(() => expect(at()).toBe('/setup/shipping'));
  expect(setupLeft({ settings: settingsStore.get('default')!, products: [], apps: [] })).toContain('products');
});

it('an edit not saved, or a failed save, never leaves the step', async () => {
  open('/setup/carts', <Shell step="carts" dirty />);
  fireEvent.click(screen.getByRole('button', { name: 'التالي' }));
  fireEvent.click(screen.getByRole('button', { name: 'السابق' }));
  fireEvent.click(screen.getByRole('button', { name: /طرق الدفع/ }));
  expect(at()).toBe('/setup/carts');
  expect(api).not.toHaveBeenCalled();

  cleanup();
  api.mockRejectedValue(new Error('لا اتصال'));
  open('/setup/carts', <Shell step="carts" />);
  fireEvent.click(screen.getByRole('button', { name: 'التالي' }));
  await waitFor(() => expect(api).toHaveBeenCalled());
  expect(at()).toBe('/setup/carts');
});

it('ending with something needed missing returns to it instead of saying ready', async () => {
  open('/setup/account', <Shell step="account" />);
  fireEvent.click(screen.getByRole('button', { name: 'إنهاء' }));
  await waitFor(() => expect(at()).toBe('/setup/products'));
});

it('stays in its step when a save completes it', async () => {
  const Page = () => <SetupPage step={useLocation().pathname.split('/')[2]} />;
  open('/setup', <Page />);
  await waitFor(() => expect(at()).toBe('/setup/store'));
  act(() => settingsStore.update('default', (s) => ({ ...s, store: { ...s.store, phone: '01012345678' } })));
  expect(at()).toBe('/setup/store');
  expect(screen.getByText('محتوى store')).toBeTruthy();
});

const First = () => {
  useSetupFirst(true);
  return null;
};

it('opens by itself on the home page only, for the owner, until it is turned off', async () => {
  open('/', <First />);
  await waitFor(() => expect(at()).toBe('/setup'));
  cleanup();
  open('/orders', <First />);
  expect(at()).toBe('/orders');
  cleanup();
  session.role = 'member';
  open('/', <First />);
  expect(at()).toBe('/');
  cleanup();
  session.role = 'owner';
  settingsStore.update('default', (s) => ({ ...s, setup: { reviewed: [], hidden: true } }));
  open('/', <First />);
  expect(at()).toBe('/');
});

it('the floating button opens the first step left, and goes when nothing is', async () => {
  const page = (
    <>
      <SetupButton />
      <BottomBarsHost />
    </>
  );
  settingsStore.update('default', (s) => ({ ...s, store: { ...s.store, phone: '01012345678' } }));
  open('/orders', page);
  fireEvent.click(await screen.findByRole('button', { name: /إكمال تجهيز المتجر/ }));
  expect(at()).toBe('/setup/products');
  cleanup();
  session.role = 'member';
  open('/orders', page);
  expect(screen.queryByRole('button', { name: /إكمال تجهيز/ })).toBeNull();
});
