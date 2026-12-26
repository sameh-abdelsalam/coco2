// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { WaitInput } from '@/components/common/WaitInput';
import { remindedBefore, unitOf, waitWords } from '@/lib/wait-words';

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

it('says whether a reminder comes before the wait for a reply ends, hours of the day counted', () => {
  expect(remindedBefore({ hours: 3 }, 1, [{ hours: 6 }])).toBe(24);
  expect(remindedBefore({ hours: 24 }, 1, [{ hours: 6 }])).toBe(0);
  expect(remindedBefore({ hours: 24, at: 10 }, 1, [{ hours: 24, at: 16 }])).toBe(24);
  // The second of two reminders after 4 hours is at 8; the automatic cancel may come first too.
  expect(remindedBefore({ hours: 4 }, 2, [{ hours: 6 }])).toBe(0);
  expect(remindedBefore({ hours: 6 }, 1, [{ hours: 24 }, { hours: 3 }])).toBe(0);
  // 20 hours after a request at 8 PM is 4 PM, past the 9 AM the reply time ends at.
  const some = remindedBefore({ hours: 20 }, 1, [{ hours: 24, at: 9 }]);
  expect(some > 0 && some < 24).toBe(true);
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
