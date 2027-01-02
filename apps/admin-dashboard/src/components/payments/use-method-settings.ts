import { useState } from 'react';
import type { Integration, PrepaySettings } from '@/lib/integrations-store';
import { saveAppSettings } from '@/lib/api/integrations-api';
import { numberText, optionDraft, optionOf, prepayFromSettings, textNumber, type OptionDraft } from '@/lib/payment-prepay';
import { scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { useSectionSaves } from '@/lib/section-save';
import { notify } from '@/lib/notify';

/** One payment method as its pages edit it: amounts stay as typed, so "12." can be written. */
export interface MethodDraft {
  enabled: boolean;
  accounts: { value: string; shown: boolean }[];
  shownName: string;
  extraFee: string;
  maxOrderValue: string;
  full: OptionDraft;
  shipping: OptionDraft;
  deposit: OptionDraft;
  depositRule: PrepaySettings['depositRule'];
  depositValue: string;
  depositPercent: string;
  defaultChoice: NonNullable<PrepaySettings['defaultChoice']>;
  partMinOrder: string;
  /** The time part of the transfer rules, apart because it has its own page. */
  wait: Pick<PrepaySettings, 'timeoutMinutes' | 'reminderAuto' | 'reminderMinutes'>;
}

const draftOf = ({ enabled, settings: s }: Integration): MethodDraft => {
  const p = prepayFromSettings(s.prepay);
  const accounts = (s.accounts ?? []).filter((a) => a.trim()).map((value) => ({ value, shown: !s.hiddenAccounts?.includes(value) }));
  return {
    enabled,
    accounts: accounts.length ? accounts : [{ value: '', shown: true }],
    shownName: s.shownName ?? '',
    extraFee: numberText(s.extraFee),
    maxOrderValue: numberText(s.maxOrderValue),
    full: optionDraft(p.full),
    shipping: optionDraft(p.shipping),
    deposit: optionDraft(p.deposit),
    depositRule: p.depositRule,
    depositValue: numberText(p.depositValue),
    depositPercent: numberText(p.depositPercent),
    defaultChoice: p.defaultChoice ?? 'wallet',
    partMinOrder: numberText(p.partMinOrder),
    wait: { timeoutMinutes: p.timeoutMinutes, reminderAuto: p.reminderAuto, reminderMinutes: p.reminderMinutes },
  };
};

/** The transfer rules a draft holds, as the server keeps them. */
export const prepayOf = (d: MethodDraft): PrepaySettings => ({
  full: optionOf(d.full),
  shipping: optionOf(d.shipping),
  deposit: optionOf(d.deposit),
  depositRule: d.depositRule,
  depositValue: textNumber(d.depositValue),
  depositPercent: textNumber(d.depositPercent),
  defaultChoice: d.defaultChoice,
  partMinOrder: textNumber(d.partMinOrder),
  ...d.wait,
});

/** The settings of one payment method, each card saving only its own fields. */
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
      const accounts = d.accounts.map((a) => ({ ...a, value: a.value.trim() })).filter((a) => a.value);
      const failed = await saveAppSettings(app, d.enabled, {
        extraFee: textNumber(d.extraFee),
        maxOrderValue: textNumber(d.maxOrderValue),
        ...(app.id !== 'cod' && {
          accounts: accounts.map((a) => a.value),
          hiddenAccounts: accounts.filter((a) => !a.shown).map((a) => a.value),
          shownName: d.shownName.trim() || undefined,
          prepay: prepayOf(d),
        }),
      });
      if (failed) {
        setErrors(failed.fields);
        if (Object.keys(failed.fields).length) scrollToFirstError();
        notify.error(`تعذّر حفظ إعدادات ${app.name}`, { description: failed.error });
        return failed.error || 'تعذّر الحفظ';
      }
      // The screen shows what was saved: no empty rows, and "20.50" as 20.5.
      const now = readsBack(app, d, accounts);
      setDraft((last) => scope(now, last));
      notify.success(`تم حفظ إعدادات ${app.name}`);
      return undefined;
    },
  });

  /** One card: the fields it owns, and the errors that stop its save. */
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

/** What the saved draft reads back as. */
const readsBack = (app: Integration, d: MethodDraft, accounts: MethodDraft['accounts']): MethodDraft =>
  draftOf({
    ...app,
    enabled: d.enabled,
    settings: {
      accounts: accounts.map((a) => a.value),
      hiddenAccounts: accounts.filter((a) => !a.shown).map((a) => a.value),
      shownName: d.shownName.trim(),
      extraFee: textNumber(d.extraFee),
      maxOrderValue: textNumber(d.maxOrderValue),
      prepay: prepayOf(d),
    },
  });
