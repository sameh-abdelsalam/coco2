// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Star } from 'lucide-react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ role: 'owner' }));
vi.mock('@/lib/api/session', () => ({ currentUser: () => session }));

import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';

afterEach(cleanup);
beforeEach(() => (session.role = 'owner'));

const page = (at = '/x', dirty = false) => {
  const section = { dirty, saving: false, onSave: vi.fn(), onCancel: vi.fn() };
  const step = (id: string) => (
    <SettingsStep id={id} icon={Star} title={`خطوة ${id}`} description="سؤال" value={`قيمة ${id}`} example="مثال" affects="شيء" section={section}>
      <p>محتوى {id}</p>
    </SettingsStep>
  );
  render(
    <MemoryRouter initialEntries={[at]}>
      <SettingsSteps first="a">
        {step('a')}
        {step('b')}
      </SettingsSteps>
    </MemoryRouter>,
  );
  return section;
};
const isOpen = (id: string) => screen.getByRole('button', { name: `خطوة ${id}` }).getAttribute('aria-expanded') === 'true';

it('opens the first step, then one step at a time', () => {
  page();
  expect([isOpen('a'), isOpen('b')]).toEqual([true, false]);
  fireEvent.click(screen.getByRole('button', { name: 'خطوة b' }));
  expect([isOpen('a'), isOpen('b')]).toEqual([false, true]);
});

it('brings the step just opened to its start on screen, and nothing on the first draw', () => {
  vi.useFakeTimers();
  const moved: string[] = [];
  Element.prototype.scrollIntoView = function () {
    moved.push(this.querySelector('h2')?.textContent ?? '');
  };
  page();
  vi.advanceTimersByTime(1000);
  expect(moved).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'خطوة b' }));
  vi.advanceTimersByTime(1000);
  expect(moved).toEqual(['خطوة b']);
  vi.useRealTimers();
});

it('opens the step a link asks for, and says the saved value on the heads', () => {
  page('/x?step=b');
  expect([isOpen('a'), isOpen('b')]).toEqual([false, true]);
  expect(screen.getByText('قيمة a')).toBeTruthy();
});

it('saves with the button of the open step, and an unsaved edit shows on a closed head only', () => {
  const section = page('/x', true);
  expect(screen.getByText('قيمة a')).toBeTruthy();
  expect(screen.queryByText('قيمة b')).toBeNull();
  fireEvent.click(screen.getAllByRole('button', { name: 'حفظ' })[0]);
  expect(section.onSave).toHaveBeenCalledOnce();
});

it('shows a team member no settings', () => {
  session.role = 'member';
  page();
  expect(screen.queryByText('محتوى a')).toBeNull();
});
