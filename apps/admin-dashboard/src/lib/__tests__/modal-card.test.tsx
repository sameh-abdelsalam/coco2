// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bell } from 'lucide-react';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

it('modal takes focus, makes the page inert, and gives focus back', () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  const opener = document.createElement('button');
  opener.textContent = 'فتح';
  root.appendChild(opener);
  opener.focus();
  const { unmount } = render(
    <ModalOverlay>
      <div role="dialog" aria-modal="true">
        <button type="button">داخل النافذة</button>
      </div>
    </ModalOverlay>,
  );
  expect(document.activeElement?.textContent).toBe('داخل النافذة');
  expect(root.hasAttribute('inert')).toBe(true);
  unmount();
  expect(root.hasAttribute('inert')).toBe(false);
  expect(document.activeElement).toBe(opener);
});

it('card aside keeps its own click and the heading is not inside a button', () => {
  const toggle = vi.fn();
  const aside = vi.fn();
  render(
    <Card
      icon={Bell}
      title="التنبيهات"
      description="شرح"
      open={false}
      onToggle={toggle}
      aside={
        <button type="button" onClick={aside}>
          إجراء جانبي
        </button>
      }
    >
      محتوى
    </Card>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'إجراء جانبي' }));
  expect(aside).toHaveBeenCalledOnce();
  expect(toggle).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'التنبيهات' }).closest('button')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'التنبيهات' }));
  expect(toggle).toHaveBeenCalledOnce();
});

it('button defaults to type button inside forms', () => {
  render(
    <form>
      <Button>حفظ</Button>
    </form>,
  );
  expect((screen.getByRole('button', { name: 'حفظ' }) as HTMLButtonElement).type).toBe('button');
});
