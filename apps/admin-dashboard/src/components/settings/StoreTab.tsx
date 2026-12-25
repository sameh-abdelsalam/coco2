import { StoreSettings } from '@/components/settings/StoreSettings';
import type { FieldErrors } from '@/components/common/form';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { useSettingsDraft } from '@/lib/settings-draft';
import { isSocialAccount } from '@/lib/social-account';

const isMobile = (v: string) => !v.trim() || isEgyptMobile(v);

/** The store's own settings with their draft and checks: a tab of the settings, and a step of the guided setup. */
export function StoreTab() {
  const { saved, draft, setDraft, errors, show, partOf } = useSettingsDraft();
  return (
    <StoreSettings
      errors={errors}
      s={draft.store}
      was={saved.store}
      set={(p) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }))}
      section={partOf('store')}
      validateInfo={() => show(draft.store.name.trim() ? {} : { storeName: 'اكتب اسم المتجر.' })}
      validateSocial={() =>
        show(
          Object.fromEntries(
            Object.entries(draft.store.social)
              .filter(([k, v]) => !isSocialAccount(k, v))
              .map(([k]) => [k, 'اكتب اسم الحساب أو رابطه على نفس المنصة.']),
          ),
        )
      }
      validateContact={() => {
        const e: FieldErrors = {};
        if (!isMobile(draft.store.phone)) e.phone = PHONE_ERROR;
        if (!isMobile(draft.store.whatsapp)) e.whatsapp = PHONE_ERROR;
        if (draft.store.email && !/^\S+@\S+\.\S+$/.test(draft.store.email)) e.email = 'البريد الإلكتروني غير صحيح.';
        return show(e);
      }}
    />
  );
}
