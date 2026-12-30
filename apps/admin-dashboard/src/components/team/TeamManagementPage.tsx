import { countWords } from '@/lib/count-words';
import { addDaysISO, isoDay, todayISO, cairoFormat } from '@/lib/order-dates';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Pencil, Trash2, UserPlus, Users } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { FloatingRangeCalendar, sideLabel } from '@/components/ui/floating-range-calendar';
import { cn } from 'cn';
import { DataTable, ConfirmDialog, DataTableToolbar, EmptyTableRow, RecordNo, TABLE_CARD } from '@/components/data-table';
import { Card } from '@/components/ui/card';
import { Chips, chipCls } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { loadMembers, loadPerformance, removeMember, PERFORMANCE_ACTIONS, type MemberPerformance, type TeamMember } from '@/lib/api/team-api';
import { notify } from '@/lib/notify';
import { numberMatches, urlSearch } from '@/lib/record-numbers';
import { phoneDigits } from '@/lib/phone';
import { lastSeen, useRead } from '@/lib/last-seen';
import { DateLines } from '@/components/common/DateLines';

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
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  // A member added, changed or stopped elsewhere shows at once (live areas team, employees, managers).
  // A failed read never shows as an empty team: the last real list stays, or the table says it failed.
  const seen = useRead(
    TEAM_KEY,
    async () => {
      const [m, p] = await Promise.allSettled([loadMembers(), loadPerformance(...periodRange(DEFAULT_PERIOD))]);
      if (p.status === 'rejected') notify.error('تعذّر تحميل أداء الفريق', { description: errorMessage(p.reason) });
      if (m.status === 'rejected') throw m.reason;
      return { members: m.value, performance: p.status === 'fulfilled' ? p.value : (lastSeen<TeamData>(TEAM_KEY)?.performance ?? []) };
    },
    { areas: ['team', 'employees', 'managers'] },
  );
  const data = seen.data;
  const failed = !!seen.error;
  const members = data?.members ?? (failed ? [] : null);
  const reload = seen.reload;
  useEffect(() => {
    if (seen.error) notify.error('تعذّر تحميل أعضاء الفريق', { description: seen.error });
  }, [seen.error]);

  const shown = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const digits = phoneDigits(q);
    return (members ?? []).filter((m) => !q || numberMatches(m.number, q) || m.name.toLowerCase().includes(q) || (digits !== '' && phoneDigits(m.phone).includes(digits)));
  }, [members, searchQuery]);

  return (
    <div className="space-y-3">
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث بالاسم أو رقم الموبايل أو رقم العضو"
        primaryAction={{ label: 'إضافة عضو', icon: UserPlus, onClick: () => navigate('/team/new') }}
      />

      {members === null ? (
        <div className="flex justify-center py-16">
          <DotsSpinner />
        </div>
      ) : (
        <>
          <div className={TABLE_CARD}>
            {
              <DataTable className="table-auto w-full text-xs">
                <thead className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line)] text-[var(--c-text-2)]">
                  <tr>
                    <th className="py-2.5 px-2 text-center font-bold">العضو</th>
                    <th className="py-2.5 px-2 text-center font-bold">رقم الموبايل</th>
                    <th className="py-2.5 px-2 text-center font-bold">الصلاحيات</th>
                    <th className="py-2.5 px-2 text-center font-bold">الحالة</th>
                    <th className="py-2.5 px-2 text-center font-bold">آخر نشاط</th>
                    <th className="py-2.5 px-2 text-center font-bold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--c-line)]">
                  {shown.map((m) => (
                    <tr key={m.id} className="motion-row">
                      <td className="py-3 px-2 text-center font-bold text-[var(--c-text)]">
                        {m.name}
                        <RecordNo number={m.number} />
                      </td>
                      <td className="py-3 px-2 text-center text-[var(--c-text-2)]" dir="ltr">
                        {m.phone}
                      </td>
                      <td className="py-3 px-2 text-center text-[var(--c-text)]">
                        {m.role === 'owner' ? 'كل الصلاحيات (مالك المتجر)' : countWords(m.permissions.length, 'permission')}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <span className={cn('font-bold', m.active ? 'text-[var(--c-brand)]' : 'text-[var(--c-muted)]')}>{m.active ? 'نشط' : 'موقوف'}</span>
                      </td>
                      <td className="py-3 px-2 text-center text-[var(--c-text-2)]">
                        {m.lastActivity ? <DateLines text={cairoFormat({ dateStyle: 'short', timeStyle: 'short' }).format(new Date(m.lastActivity))} /> : 'لا يوجد'}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => navigate(`/team/${m.id}/edit`)}
                          title="تعديل"
                          aria-label={`تعديل ${m.name}`}
                          className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {m.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => setRemoving(m)}
                            title="حذف"
                            aria-label={`حذف ${m.name}`}
                            className="motion-micro p-1.5 mr-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {shown.length === 0 && (
                    <EmptyTableRow
                      colSpan={6}
                      filtered={!!searchQuery.trim() && !(failed && !data)}
                      empty={failed && !data ? 'تعذّر تحميل أعضاء الفريق.' : 'لا يوجد أعضاء مضافون بعد.'}
                      noMatch="لا يوجد أعضاء مطابقون للبحث."
                    />
                  )}
                </tbody>
              </DataTable>
            }
          </div>

          {data && <PerformanceCard initial={data.performance} />}
        </>
      )}
      <ConfirmDialog
        open={removing !== null}
        destructive
        title={`حذف ${removing?.name ?? ''} من الفريق`}
        description="لا يستطيع العضو الدخول بعد الحذف، ويختفي من قائمة الفريق. تبقى عملياته السابقة في سجلات الطلبات باسمه."
        confirmLabel="حذف العضو"
        doneMessage={false}
        onConfirm={() => {
          const m = removing;
          setRemoving(null);
          // Done is said only after the server removed the member.
          if (m)
            void removeMember(m.id).then(
              () => {
                notify.success('تم حذف العضو من الفريق');
                return reload();
              },
              (e) => notify.error('تعذّر حذف العضو', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

/** The page's last loaded data, shown at once when the page opens again (a member's edit page reads it too). */
const TEAM_KEY = 'team';
type TeamData = { members: TeamMember[]; performance: MemberPerformance[] };

const PERIODS = [
  { id: '1', label: 'اليوم' },
  { id: '7', label: 'آخر 7 أيام' },
  { id: '30', label: 'آخر 30 يومًا' },
];
const DEFAULT_PERIOD = '7';

const dayText = isoDay;
// Presets count Cairo days, never the device's time zone.
const periodRange = (days: string): [string, string] => [addDaysISO(todayISO(), -(Number(days) - 1)), todayISO()];

/**
 * What each member did in the chosen period (counted from now on: older actions are not attributed).
 * Starts with the default period loaded by the page; changing the period keeps the table in place
 * and swaps its numbers when they arrive, so the card never collapses.
 */
function PerformanceCard({ initial }: { initial: MemberPerformance[] }) {
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const [rows, setRows] = useState<MemberPerformance[]>(initial);
  const [loading, setLoading] = useState(false);

  // Only the newest period's answer is shown: a slower older one never overwrites it.
  const ticket = useRef(0);
  useEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );

  // The page read the default period again (after a delete or a live change): show it only
  // while the default period is the one on screen; a chosen period is never yanked away.
  // The period of the rows on screen, put back when another one cannot be read.
  const shown = useRef<{ days: string; range?: DateRange }>({ days: DEFAULT_PERIOD });
  const daysRef = useRef(days);
  daysRef.current = days;
  useEffect(() => {
    if (daysRef.current !== DEFAULT_PERIOD) return;
    ticket.current++;
    setRows(initial);
    shown.current = { days: DEFAULT_PERIOD };
    setLoading(false);
  }, [initial]);

  const [range, setRange] = useState<DateRange>();

  const choose = (next: string) => read(next, periodRange(next));
  const chooseRange = (r: DateRange) => {
    setRange(r);
    if (r.from) read('custom', [dayText(r.from), dayText(r.to ?? r.from)], r);
  };
  const read = (next: string, [from, to]: [string, string], picked?: DateRange) => {
    const mine = ++ticket.current;
    setDays(next);
    setLoading(true);
    loadPerformance(from, to)
      .then((r) => {
        if (mine !== ticket.current) return;
        setRows(r);
        shown.current = { days: next, range: picked };
      })
      .catch((e) => {
        if (mine !== ticket.current) return;
        setDays(shown.current.days); // the numbers on screen are still that period's
        setRange(shown.current.range);
        notify.error('تعذّر تحميل أداء الفريق', { description: errorMessage(e) });
      })
      .finally(() => {
        if (mine === ticket.current) setLoading(false);
      });
  };

  return (
    <Card icon={Users} title="أداء الفريق" description="ما أنجزه كل عضو في الفترة المختارة. تُحسب العمليات منذ تفعيل إدارة الفريق.">
      <Chips label="الفترة" options={PERIODS} value={days} onChange={choose} />
      <div className="flex flex-wrap gap-1.5">
        <FloatingRangeCalendar value={days === 'custom' ? range : undefined} onApply={chooseRange}>
          {(side, day) => (
            <button type="button" className={chipCls(days === 'custom')}>
              <CalendarDays className="w-3.5 h-3.5" />
              {sideLabel(side, day)}
            </button>
          )}
        </FloatingRangeCalendar>
      </div>
      {
        <div
          className={cn(
            'motion-micro bg-[var(--c-surface)] border border-[var(--c-line)] overflow-hidden rounded-icon max-md:border-0 max-md:overflow-visible',
            loading && 'opacity-60',
          )}
        >
          <DataTable className="table-auto w-full text-xs">
            <thead className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line)] text-[var(--c-text-2)]">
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
            <tbody className="divide-y divide-[var(--c-line)]">
              {rows.map((p) => (
                <tr key={p.userId}>
                  <td className="py-3 px-2 text-center font-bold text-[var(--c-text)]">
                    {p.name}
                    <RecordNo number={p.number} />
                  </td>
                  {PERFORMANCE_ACTIONS.map((a) => (
                    <td key={a.key} className="py-3 px-2 text-center text-[var(--c-text)]">
                      {p.counts[a.key] ?? 0}
                    </td>
                  ))}
                  <td className="py-3 px-2 text-center font-bold text-[var(--c-brand)]">{p.total}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      }
    </Card>
  );
}
