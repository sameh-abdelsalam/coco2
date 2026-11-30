import { isoDay } from '@/lib/order-dates';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Trash2, UserPlus } from 'lucide-react';
import { cn } from 'cn';
import { ConfirmDialog, DataTableToolbar, EmptyTableRow, RecordNo, TABLE_CARD } from '@/components/data-table';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { Chips } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { loadMembers, loadPerformance, removeMember, PERFORMANCE_ACTIONS, type MemberPerformance, type TeamMember } from '@/lib/api/team-api';
import { notify } from '@/lib/notify';
import { numberMatches, urlSearch } from '@/lib/record-numbers';

/**
 * إدارة الفريق (owner, 2026-11-26): the team members with their numbers, what each may do and when
 * they last worked, and the team's performance in a period (orders created, confirmed, cancelled,
 * shipped, delivered and transfers confirmed by each member). Adding and editing open the member
 * page (/team/new, /team/<id>/edit). Works on the API only.
 */
export function TeamManagementPage() {
  const navigate = useNavigate();
  // Members and the default performance load together and appear at once (one swap, no second
  // jump); the last result is kept so opening the page again shows it at once while it refreshes.
  const [data, setData] = useState<{ members: TeamMember[]; performance: MemberPerformance[] } | null>(lastLoaded);
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const members = data?.members ?? null;

  const reload = useCallback(async () => {
    const [members, performance] = await Promise.all([
      loadMembers().catch((e) => {
        notify.error('تعذّر تحميل أعضاء الفريق', { description: errorMessage(e) });
        return [] as TeamMember[];
      }),
      loadPerformance(...periodRange(DEFAULT_PERIOD)).catch((e) => {
        notify.error('تعذّر تحميل أداء الفريق', { description: errorMessage(e) });
        return [] as MemberPerformance[];
      }),
    ]);
    lastLoaded = { members, performance };
    setData(lastLoaded);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const shown = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (members ?? []).filter((m) => !q || numberMatches(m.number, q) || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q));
  }, [members, searchQuery]);

  return (
    <div className="space-y-3">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث بالاسم أو البريد أو رقم العضو"
        primaryAction={{ label: 'إضافة عضو', icon: UserPlus, onClick: () => navigate('/team/new') }}
      />

      {members === null ? (
        <div className="flex justify-center py-16">
          <DotsSpinner />
        </div>
      ) : (
      <>
      <div className={TABLE_CARD}>
        {(
          <table className="table-auto w-full text-xs">
            <thead className="bg-[#EAF7F0] border-b border-[#C8C8C8] text-[#555555]">
              <tr>
                <th className="py-2.5 px-2 text-center font-bold">العضو</th>
                <th className="py-2.5 px-2 text-center font-bold">البريد الإلكتروني</th>
                <th className="py-2.5 px-2 text-center font-bold">الصلاحيات</th>
                <th className="py-2.5 px-2 text-center font-bold">الحالة</th>
                <th className="py-2.5 px-2 text-center font-bold">آخر نشاط</th>
                <th className="py-2.5 px-2 text-center font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C8C8C8]">
              {shown.map((m) => (
                <tr key={m.id} className="motion-row">
                  <td className="py-3 px-2 text-center font-bold text-[#333333]">
                    {m.name}
                    <RecordNo number={m.number} />
                  </td>
                  <td className="py-3 px-2 text-center text-[#555555]" dir="ltr">
                    {m.email}
                  </td>
                  <td className="py-3 px-2 text-center text-[#333333]">{m.role === 'owner' ? 'كل الصلاحيات (مالك المتجر)' : `${m.permissions.length} صلاحية`}</td>
                  <td className="py-3 px-2 text-center">
                    <span className={cn('font-bold', m.active ? 'text-[#0B5E3B]' : 'text-[#737373]')}>{m.active ? 'نشط' : 'موقوف'}</span>
                  </td>
                  <td className="py-3 px-2 text-center text-[#555555]">{m.lastActivity ? new Date(m.lastActivity).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }) : 'لا يوجد'}</td>
                  <td className="py-3 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => navigate(`/team/${m.id}/edit`)}
                      title="تعديل"
                      aria-label={`تعديل ${m.name}`}
                      className="motion-micro p-1.5 rounded-icon bg-white text-[#333333] border border-[#A8A8A8] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {m.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={() => setRemoving(m)}
                        title="حذف"
                        aria-label={`حذف ${m.name}`}
                        className="motion-micro p-1.5 mr-1.5 rounded-icon bg-white text-rose-700 border border-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <EmptyTableRow colSpan={6} filtered={!!searchQuery.trim()} empty="لا يوجد أعضاء مضافون بعد." noMatch="لا يوجد أعضاء مطابقون للبحث." />
              )}
            </tbody>
          </table>
        )}
      </div>

      <PerformanceCard initial={data!.performance} />
      </>
      )}
      <ConfirmDialog
        open={removing !== null}
        destructive
        title={`حذف ${removing?.name ?? ''} من الفريق`}
        description="لا يستطيع العضو الدخول بعد الحذف، ويختفي من قائمة الفريق. تبقى عملياته السابقة في سجلات الطلبات باسمه."
        confirmLabel="حذف العضو"
        doneMessage="تم حذف العضو من الفريق"
        onConfirm={() => {
          const m = removing;
          setRemoving(null);
          if (m) void removeMember(m.id).then(reload, (e) => notify.error('تعذّر حذف العضو', { description: errorMessage(e) }));
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

/** The page's last loaded data, shown at once when the page opens again. */
let lastLoaded: { members: TeamMember[]; performance: MemberPerformance[] } | null = null;

const PERIODS = [
  { id: '1', label: 'اليوم' },
  { id: '7', label: 'آخر 7 أيام' },
  { id: '30', label: 'آخر 30 يومًا' },
];
const DEFAULT_PERIOD = '7';

const dayText = isoDay;
const periodRange = (days: string): [string, string] => [dayText(new Date(Date.now() - (Number(days) - 1) * 86400000)), dayText(new Date())];

/**
 * What each member did in the chosen period (counted from now on: older actions are not attributed).
 * Starts with the default period loaded by the page; changing the period keeps the table in place
 * and swaps its numbers when they arrive, so the card never collapses.
 */
function PerformanceCard({ initial }: { initial: MemberPerformance[] }) {
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const [rows, setRows] = useState<MemberPerformance[]>(initial);
  const [loading, setLoading] = useState(false);

  useEffect(() => setRows(initial), [initial]);

  const choose = (next: string) => {
    setDays(next);
    setLoading(true);
    loadPerformance(...periodRange(next))
      .then(setRows)
      .catch((e) => notify.error('تعذّر تحميل أداء الفريق', { description: errorMessage(e) }))
      .finally(() => setLoading(false));
  };

  return (
    <SettingsCard title="أداء الفريق" hint="ما أنجزه كل عضو في الفترة المختارة. تُحسب العمليات منذ تفعيل إدارة الفريق.">
      <Chips label="الفترة" options={PERIODS} value={days} onChange={choose} />
      {(
        <div className={cn('motion-micro bg-white border border-[#C8C8C8] overflow-hidden rounded-icon', loading && 'opacity-60')}>
          <table className="table-auto w-full text-xs">
            <thead className="bg-[#EAF7F0] border-b border-[#C8C8C8] text-[#555555]">
              <tr>
                <th className="py-2.5 px-2 text-center font-bold">العضو</th>
                {PERFORMANCE_ACTIONS.map((a) => (
                  <th key={a.key} className="py-2.5 px-2 text-center font-bold">
                    {a.label}
                  </th>
                ))}
                <th className="py-2.5 px-2 text-center font-bold">كل العمليات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C8C8C8]">
              {rows.map((p) => (
                <tr key={p.userId}>
                  <td className="py-3 px-2 text-center font-bold text-[#333333]">
                    {p.name}
                    <RecordNo number={p.number} />
                  </td>
                  {PERFORMANCE_ACTIONS.map((a) => (
                    <td key={a.key} className="py-3 px-2 text-center text-[#333333]">
                      {p.counts[a.key] ?? 0}
                    </td>
                  ))}
                  <td className="py-3 px-2 text-center font-bold text-[#0B5E3B]">{p.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  );
}
