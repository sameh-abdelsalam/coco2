import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, UserPlus } from 'lucide-react';
import { cn } from 'cn';
import { DataTableToolbar, RecordNo } from '@/components/data-table';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { Chips } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage, isApiMode } from '@/lib/api/client';
import { loadMembers, loadPerformance, PERFORMANCE_ACTIONS, type MemberPerformance, type TeamMember } from '@/lib/api/team-api';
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
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [searchQuery, setSearchQuery] = useState(urlSearch);

  const reload = useCallback(async () => {
    try {
      setMembers(await loadMembers());
    } catch (e) {
      notify.error('تعذّر تحميل أعضاء الفريق', { description: errorMessage(e) });
      setMembers([]);
    }
  }, []);

  useEffect(() => {
    if (isApiMode) void reload();
  }, [reload]);

  const shown = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (members ?? []).filter((m) => !q || numberMatches(m.number, q) || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q));
  }, [members, searchQuery]);

  if (!isApiMode) {
    return (
      <SettingsCard title="إدارة الفريق">
        <p className="text-xs text-[#526174]">أعضاء الفريق وصلاحياتهم يعملون عند تشغيل اللوحة على الخادم.</p>
      </SettingsCard>
    );
  }

  return (
    <div className="space-y-3">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث بالاسم أو البريد أو رقم العضو"
        primaryAction={{ label: 'إضافة عضو', icon: UserPlus, onClick: () => navigate('/team/new') }}
      />

      <div className="bg-white border border-[#C5CED9] shadow-xs overflow-hidden rounded-[5px]">
        {members === null ? (
          <div className="flex justify-center py-8">
            <DotsSpinner />
          </div>
        ) : (
          <table className="table-auto w-full text-xs">
            <thead className="bg-[#F1F4F7] border-b border-[#C5CED9] text-[#526174]">
              <tr>
                <th className="py-2.5 px-2 text-center font-bold">العضو</th>
                <th className="py-2.5 px-2 text-center font-bold">البريد الإلكتروني</th>
                <th className="py-2.5 px-2 text-center font-bold">الصلاحيات</th>
                <th className="py-2.5 px-2 text-center font-bold">الحالة</th>
                <th className="py-2.5 px-2 text-center font-bold">آخر نشاط</th>
                <th className="py-2.5 px-2 text-center font-bold">تعديل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7EE]">
              {shown.map((m) => (
                <tr key={m.id} className="motion-row">
                  <td className="py-3 px-2 text-center font-bold text-[#17212F]">
                    {m.name}
                    <RecordNo number={m.number} />
                  </td>
                  <td className="py-3 px-2 text-center text-[#526174]" dir="ltr">
                    {m.email}
                  </td>
                  <td className="py-3 px-2 text-center text-[#17212F]">{m.role === 'owner' ? 'كل الصلاحيات (مالك المتجر)' : `${m.permissions.length} صلاحية`}</td>
                  <td className="py-3 px-2 text-center">
                    <span className={cn('font-bold', m.active ? 'text-[#007E33]' : 'text-[#68778A]')}>{m.active ? 'نشط' : 'موقوف'}</span>
                  </td>
                  <td className="py-3 px-2 text-center text-[#526174]">{m.lastActivity ? new Date(m.lastActivity).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : 'لا يوجد'}</td>
                  <td className="py-3 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => navigate(`/team/${m.id}/edit`)}
                      title="تعديل"
                      aria-label={`تعديل ${m.name}`}
                      className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#68778A]">
                    لا يوجد أعضاء مطابقون.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      <PerformanceCard />
    </div>
  );
}

const PERIODS = [
  { id: '1', label: 'اليوم' },
  { id: '7', label: 'آخر 7 أيام' },
  { id: '30', label: 'آخر 30 يومًا' },
];

const dayText = (d: Date) => d.toISOString().slice(0, 10);

/** What each member did in the chosen period (counted from now on: older actions are not attributed). */
function PerformanceCard() {
  const [days, setDays] = useState('7');
  const [rows, setRows] = useState<MemberPerformance[] | null>(null);

  useEffect(() => {
    const to = new Date();
    const from = new Date(Date.now() - (Number(days) - 1) * 86400000);
    setRows(null);
    loadPerformance(dayText(from), dayText(to))
      .then(setRows)
      .catch((e) => {
        notify.error('تعذّر تحميل أداء الفريق', { description: errorMessage(e) });
        setRows([]);
      });
  }, [days]);

  return (
    <SettingsCard title="أداء الفريق" hint="ما أنجزه كل عضو في الفترة المختارة. تُحسب العمليات منذ تفعيل إدارة الفريق.">
      <Chips label="الفترة" options={PERIODS} value={days} onChange={setDays} />
      {rows === null ? (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      ) : (
        <div className="bg-white border border-[#C5CED9] overflow-hidden rounded-[5px]">
          <table className="table-auto w-full text-xs">
            <thead className="bg-[#F1F4F7] border-b border-[#C5CED9] text-[#526174]">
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
            <tbody className="divide-y divide-[#E1E7EE]">
              {rows.map((p) => (
                <tr key={p.userId}>
                  <td className="py-3 px-2 text-center font-bold text-[#17212F]">
                    {p.name}
                    <RecordNo number={p.number} />
                  </td>
                  {PERFORMANCE_ACTIONS.map((a) => (
                    <td key={a.key} className="py-3 px-2 text-center text-[#17212F]">
                      {p.counts[a.key] ?? 0}
                    </td>
                  ))}
                  <td className="py-3 px-2 text-center font-bold text-[#007E33]">{p.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  );
}
