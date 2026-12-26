// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { WaitInput } from '@/components/common/WaitInput';
import { unitOf, waitWords } from '@/lib/wait-words';

afterEach(cleanup);

it('says a wait in the biggest unit that fits', () => {
  expect(waitWords(6, 'hour')).toBe('6 ساعات');
  expect(waitWords(48, 'hour', 16)).toBe('يومين، الساعة 4 PM');
  expect(waitWords(6, 'hour', 16)).toBe('6 ساعات');
  expect(waitWords(0.5, 'hour')).toBe('30 دقيقة');
  expect(waitWords(1440, 'minute')).toBe('يوم واحد');
  expect(unitOf(90, ['minute', 'hour', 'day'])).toBe('minute');
  expect(unitOf(0, ['hour', 'day'])).toBe('hour');
});

it('keeps the number when the unit changes, and an hour of the day only for days', () => {
  let last: { value: number; at?: number } = { value: 48, at: 16 };
  const Host = () => {
    const [v, setV] = useState(last);
    return (
      <WaitInput
        label="المدة"
        base="hour"
        units={['hour', 'day']}
        hourOfDay
        value={v.value}
        at={v.at}
        onChange={(value, at) => {
          last = { value, at };
          setV(last);
        }}
      />
    );
  };
  render(<Host />);
  const box = screen.getByLabelText('المدة', { selector: 'input[inputmode="numeric"]' }) as HTMLInputElement;
  expect(box.value).toBe('2');
  fireEvent.change(box, { target: { value: '3' } });
  expect(last).toEqual({ value: 72, at: 16 });
  fireEvent.click(screen.getByRole('radio', { name: 'ساعة' }));
  expect(last).toEqual({ value: 3, at: undefined });
  // 48 typed in hours stays 48 hours while it is being written.
  fireEvent.change(box, { target: { value: '48' } });
  expect(box.value).toBe('48');
});
