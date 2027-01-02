import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound, Power, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { cn } from 'cn';
import { Field, FormActions, PasswordInput, RecordNotFound, inputCls, scrollToFirstError, type FieldErrors } from '@/components/common/form';
import { Switch } from '@/components/ui/switch';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { RecordNo } from '@/components/data-table';
import { ApiError, errorMessage } from '@/lib/api/client';
import { createMember, loadMembers, loadPermissions, setMemberPassword, updateMember, type PermissionCatalog, type TeamMember } from '@/lib/api/team-api';
import { PHONE_ERROR, isEgyptMobile, normalizePhone } from '@/lib/phone';
import { notify } from '@/lib/notify';
import { lastSeen, remember } from '@/lib/last-seen';

/**
 * Adding or editing a team member (owner, 2026-11-26). One tap on a ready role (customer service,
 * warehouse and shipping, accounting, supervisor) switches its permissions on; every permission can
 * then be changed alone, each with a line saying what it allows. Edit also stops or restarts the
 * member and sets a new password. The owner's own record keeps every permission.
 */
export function TeamMemberPage({ editId }: { editId?: string }) {
  const navigate = useNavigate();
  // What the team page and the last visit read shows at once; both are read again below.
  const [catalog, setCatalog] = useState<PermissionCatalog | null>(() => lastSeen<PermissionCatalog>('permissions') ?? null);
  const [member, setMember] = useState<TeamMember | null | undefined>(() => (editId ? lastSeen<{ members: TeamMember[] }>('team')?.members.find((x) => x.id === editId) : null));
  const [form, setForm] = useState(() =>
    member
      ? { name: member.name, phone: member.phone, password: '', active: member.active, permissions: member.permissions }
      : { name: '', phone: '', password: '', active: true, permissions: [] as string[] },
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  // Permissions picked before the catalog arrives are the merchant's choice, not the defaults'.
  const permissionsTouched = useRef(false);

  // A failed read is said as such, never as a missing member or an endless spinner.
  const [memberFailed, setMemberFailed] = useState(false);
  const [catalogFailed, setCatalogFailed] = useState(false);

  // A form filled from the remembered member is never overwritten by the fresh read (typing may have begun).
  const [fromMemory] = useState(() => !!member);

  useEffect(() => {
    // Answers that arrive after leaving the page are dropped.
    let live = true;
    loadPermissions()
      .then((c) => {
        if (!live) return;
        setCatalog(remember('permissions', c));
        if (!editId && !permissionsTouched.current) setForm((f) => ({ ...f, permissions: c.defaults }));
      })
      .catch((e) => {
        if (!live) return;
        notify.error('تعذّر تحميل الصلاحيات', { description: errorMessage(e) });
        setCatalogFailed(true);
      });
    if (editId) {
      loadMembers()
        .then((list) => {
          if (!live) return;
          const m = list.find((x) => x.id === editId) ?? null;
          if (fromMemory && m) return;
          setMember(m);
          if (m) setForm({ name: m.name, phone: m.phone, password: '', active: m.active, permissions: m.permissions });
        })
        .catch((e) => {
          if (!live) return;
          notify.error('تعذّر تحميل عضو الفريق', { description: errorMessage(e) });
          if (fromMemory) return;
          setMemberFailed(true);
          setMember(null);
        });
    }
    return () => {
      live = false;
    };
  }, [editId, fromMemory]);

  const groups = useMemo(() => {
    const out = new Map<string, PermissionCatalog['data']>();
    (catalog?.data ?? []).forEach((p) => out.set(p.group, [...(out.get(p.group) ?? []), p]));
    return [...out.entries()];
  }, [catalog]);

  const role = catalog?.roles.find((r) => r.permissions.length === form.permissions.length && r.permissions.every((p) => form.permissions.includes(p)));
  const isOwner = member?.role === 'owner';

  if (editId && member === undefined) {
    return (
      <div className="flex justify-center py-10">
        <DotsSpinner />
      </div>
    );
  }
  if (editId && member === null) {
    return (
      <RecordNotFound message={memberFailed ? 'تعذّر تحميل عضو الفريق.' : 'عضو الفريق غير موجود.'} backLabel="العودة إلى إدارة الفريق" onBack={() => navigate('/settings/team')} />
    );
  }

  const toggle = (key: string, on: boolean) => {
    permissionsTouched.current = true;
    const onOrders = catalog?.needOrdersView ?? [];
    setForm((f) => ({
      ...f,
      permissions: on
        ? [...new Set([...f.permissions, key, ...(onOrders.includes(key) ? ['orders.view'] : [])])]
        : f.permissions.filter((p) => p !== key && !(key === 'orders.view' && onOrders.includes(p))),
    }));
  };

  const save = async () => {
    const e: FieldErrors = {};
    if (!form.name.trim()) e.name = 'اكتب اسم عضو الفريق.';
    // The owner's sign-in mobile is not changed here (the API keeps it), so it is not checked.
    if (member?.role !== 'owner' && !isEgyptMobile(normalizePhone(form.phone))) e.phone = PHONE_ERROR;
    if (!editId && form.password.length < 8) e.password = 'كلمة المرور 8 أحرف على الأقل.';
    if (editId && form.password && form.password.length < 8) e.password = 'كلمة المرور 8 أحرف على الأقل.';
    if (!isOwner && form.permissions.length === 0) e.permissions = 'اختر صلاحية واحدة على الأقل.';
    setErrors(e);
    if (Object.keys(e).length) {
      scrollToFirstError();
      return;
    }
    setSaving(true);
    try {
      const input = { name: form.name.trim(), phone: normalizePhone(form.phone), active: form.active, permissions: form.permissions };
      if (editId) {
        await updateMember(editId, input);
        if (form.password) {
          try {
            await setMemberPassword(editId, form.password);
          } catch (err) {
            // The member was saved; only the password was not. Say exactly that.
            notify.error('حُفظ عضو الفريق، وتعذّر تغيير كلمة المرور', { description: errorMessage(err) });
            navigate('/settings/team');
            return;
          }
        }
        notify.success('تم حفظ عضو الفريق', { description: form.name });
      } else {
        const m = await createMember({ ...input, password: form.password });
        notify.success('تمت إضافة عضو للفريق', { description: `${m.name} ${m.number ?? ''}` });
      }
      navigate('/settings/team');
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) {
        setErrors(err.fields);
        scrollToFirstError();
      }
      notify.error('تعذّر الحفظ', { description: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <Card icon={KeyRound} title="بيانات الدخول" description="يدخل بها عضو الفريق إلى لوحة التحكم.">
        {member?.number && <RecordNo number={member.number} />}
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="الاسم" error={errors.name}>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputCls} />
          </Field>
          <Field label="رقم الموبايل" hint="يدخل به عضو الفريق إلى لوحة التحكم." error={errors.phone}>
            <input
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              disabled={member?.role === 'owner'}
              dir="ltr"
              type="tel"
              inputMode="numeric"
              className={inputCls}
            />
          </Field>
          {/* The owner's password changes from the account settings only: with the current one or a code. */}
          {!isOwner && (
            <Field label={editId ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'} hint="8 أحرف على الأقل." error={errors.password}>
              <PasswordInput value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} autoComplete="new-password" />
            </Field>
          )}
        </div>
      </Card>

      <Card icon={ShieldCheck} title="ماذا يستطيع أن يفعل؟" description="اختر دورًا جاهزًا لتفعيل صلاحياته مرة واحدة، ثم عدّل أي صلاحية كما تريد.">
        {isOwner ? (
          <p className="text-xs text-[var(--c-text-2)]">مالك المتجر لديه كل الصلاحيات دائمًا.</p>
        ) : !catalog && catalogFailed ? (
          <p className="text-xs text-rose-600">تعذّر تحميل الصلاحيات. أعد فتح الصفحة.</p>
        ) : !catalog ? (
          <div className="flex justify-center py-4">
            <DotsSpinner />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {catalog.roles.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => ((permissionsTouched.current = true), setForm((f) => ({ ...f, permissions: r.permissions })))}
                  className={cn(
                    'motion-micro text-right p-3 rounded-container border cursor-pointer',
                    role?.key === r.key ? 'border-[var(--c-brand)] bg-[var(--c-brand-soft)]' : 'border-[var(--c-line)] bg-[var(--c-surface)]',
                  )}
                >
                  <span className="block text-sm font-bold text-[var(--c-text)]">{r.label}</span>
                  <span className="block text-[11px] text-[var(--c-text-2)] mt-0.5">{r.hint}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-[var(--c-text-2)]">
              {role ? `الدور: ${role.label}` : 'صلاحيات مخصصة'} - {form.permissions.length} من {catalog.data.length} صلاحية مفعّلة.
            </p>
            {groups.map(([group, perms]) => (
              <div key={group} className="rounded-container border border-[var(--c-line)] p-3 space-y-3">
                <p className="text-xs font-bold text-[var(--c-text)]">{group}</p>
                {perms.map((p) => (
                  <Switch key={p.key} checked={form.permissions.includes(p.key)} onChange={(on) => toggle(p.key, on)} label={p.label} description={p.hint} />
                ))}
              </div>
            ))}
            {errors.permissions && (
              <p data-field-error className="text-[11px] text-rose-600">
                {errors.permissions}
              </p>
            )}
            <p className="text-[11px] text-[var(--c-muted)]">رد المبالغ وإعادة فتح طلب مغلق والحذف تحتاج دائمًا كود تطبيق المصادقة من المدير.</p>
          </div>
        )}
      </Card>

      {editId && !isOwner && (
        <Card icon={Power} title="الحالة" description="العضو الموقوف لا يستطيع الدخول.">
          <Switch
            checked={form.active}
            onChange={(on) => setForm((f) => ({ ...f, active: on }))}
            label="نشط"
            description={form.active ? 'يستطيع الدخول والعمل حسب صلاحياته.' : 'موقوف حتى تعيد تفعيله.'}
          />
        </Card>
      )}

      <FormActions saveLabel={editId ? 'حفظ التعديلات' : 'إضافة العضو'} saving={saving} onSave={() => void save()} onCancel={() => navigate('/settings/team')} />
    </div>
  );
}
