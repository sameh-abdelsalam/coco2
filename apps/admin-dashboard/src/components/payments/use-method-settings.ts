import { useState } from 'react';
import type { Integration, IntegrationSettings, PrepaySettings } from '@/lib/integrations-store';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { prepayFromSettings } from '@/lib/payment-prepay';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { useSectionSaves } from '@/lib/section-save';
import { notify } from '@/lib/notify';

type Wait = Pick<PrepaySettings, 'timeoutMinutes' | 'reminderAuto' | 'reminderMinutes'>;

/** One payment method as its page edits it: amounts stay as typed, so "12." can be written. */
export interface MethodDraft {
  enabled: boolean;
  accounts: string[];
  prepaidDiscount: string;
  extraFee: string;
  maxOrderValue: string;
  prepay: Omit<PrepaySettings, keyof Wait>;
  /** The time part of the prepay settings, apart because it has its own step. */
  wait: Wait;
}

const text = (n?: number) => (n === undefined || n === null ? '' : String(n));
const number = (s: string) => (s === '' ? undefined : Number(s));

const draftOf = (app: Integration): MethodDraft => {
  const { timeoutMinutes, reminderAuto, reminderMinutes, ...prepay } = prepayFromSettings(app.settings.prepay);
  return {
    enabled: app.enabled,
    accounts: app.settings.accounts?.length ? app.settings.accounts : [''],
    prepaidDiscount: text(app.settings.prepaidDiscount),
    extraFee: text(app.settings.extraFee),
    maxOrderValue: text(app.settings.maxOrderValue),
    prepay,
    wait: { timeoutMinutes, reminderAuto, reminderMinutes },
  };
};

/** The settings of one payment method, each step saving only its own fields. */
export function useMethodSettings(app: Integration) {
  const saved = draftOf(app);
  const key = JSON.stringify(saved);
  const [draft, setDraft] = useState(saved);
  // What was saved elsewhere reaches an untouched draft, so a later save never writes a stale copy.
  const [base, setBase] = useState(key);
  if (key !== base) {
    setBase(key);
    if (JSON.stringify(draft) === base) setDraft(saved);
  }
  const [errors, setErrors] = useState<FieldErrors>({});

  const section = useSectionSaves<MethodDraft>({
    saved,
    draft,
    setDraft,
    send: async (d, scope) => {
      const accounts = d.accounts.map((a) => a.trim()).filter(Boolean);
      const own: IntegrationSettings = { extraFee: number(d.extraFee), maxOrderValue: number(d.maxOrderValue) };
      if (app.id !== 'cod') Object.assign(own, { accounts: accounts.length ? accounts : [''], prepaidDiscount: number(d.prepaidDiscount), prepay: { ...d.prepay, ...d.wait } });
      const failed = await saveAppSettings(app, d.enabled, own);
      if (failed) {
        setErrors(failed.fields);
        if (Object.keys(failed.fields).length) scrollToFirstError();
        notify.error(`تعذّر حفظ إعدادات ${app.name}`, { description: failed.error });
        return failed.error || 'تعذّر الحفظ';
      }
      // The screen shows what was saved: no empty number rows, and "20.50" as 20.5.
      const clean = {
        ...d,
        accounts: accounts.length ? accounts : [''],
        ...Object.fromEntries((['prepaidDiscount', 'extraFee', 'maxOrderValue'] as const).map((k) => [k, text(number(d[k]))])),
      };
      setDraft((now) => scope(clean, now));
      notify.success(`تم حفظ إعدادات ${app.name}`);
      return undefined;
    },
  });

  /** One step: the fields it owns, and the errors that stop its save. */
  const step = (id: string, keys: (keyof MethodDraft)[], check?: () => FieldErrors) =>
    section(
      id,
      (from, onto) => ({ ...onto, ...Object.fromEntries(keys.map((k) => [k, from[k]])) }),
      () => {
        const found = check?.() ?? {};
        setErrors(found);
        if (!Object.keys(found).length) return true;
        scrollToFirstError();
        return false;
      },
    );

  return { saved, draft, set: (p: Partial<MethodDraft>) => setDraft((d) => ({ ...d, ...p })), errors, setErrors, step };
}
