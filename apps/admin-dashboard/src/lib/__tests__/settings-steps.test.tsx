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

const page = (need?: { text: string; to: string; label: string }, at = '/x') => {
  const section = { dirty: true, saving: false, onSave: vi.fn(), onCancel: vi.fn() };
  const step = (id: string) => (
    <SettingsStep id={id} icon={Star} title={`خطوة ${id}`} description="سؤال" example="مثال" affects="شيء" section={section}>
      <input aria-label={`خانة ${id}`} />
    </SettingsStep>
  );
  render(
    <MemoryRouter initialEntries={[at]}>
      <SettingsSteps need={need}>
        {step('a')}
        {step('b')}
      </SettingsSteps>
    </MemoryRouter>,
  );
  return section;
};

it('shows every card open, each with its own save', () => {
  const section = page();
  expect(screen.getByLabelText('خانة a')).toBeTruthy();
  const saves = screen.getAllByRole('button', { name: 'حفظ' });
  expect(saves).toHaveLength(2);
  fireEvent.click(saves[1]);
  expect(section.onSave).toHaveBeenCalledOnce();
  // The red words beside the save (owner, 2027-01-02).
  expect(screen.getAllByText('تعديلات لم تُحفظ بعد')[0].className).toContain('text-rose-700');
});

it('locks every card behind one notice when what they need is missing', () => {
  page({ text: 'يجب ربط رقم واتساب أولًا للتمكن من كذا.', to: '/settings/whatsapp', label: 'ربط رقم واتساب' });
  expect(screen.getAllByText(/يجب ربط رقم واتساب/)).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'حفظ' })).toBeNull();
  expect(screen.getByLabelText('خانة a').closest('[inert]')).toBeTruthy();
});

it('brings the card a link asks for on screen', () => {
  const moved: string[] = [];
  Element.prototype.scrollIntoView = function () {
    moved.push(this.querySelector('h2')?.textContent ?? '');
  };
  page(undefined, '/x?step=b');
  expect(moved).toEqual(['خطوة b']);
});

it('shows a team member no settings', () => {
  session.role = 'member';
  page();
  expect(screen.queryByLabelText('خانة a')).toBeNull();
});
