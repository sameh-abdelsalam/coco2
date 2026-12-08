import { useCallback, useEffect, useState } from 'react';
import { Eye, History, RotateCcw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, DetailsTable } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

interface Entry {
  id: string;
  label: 'original' | 'publish' | 'rollback' | 'reset' | 'restore' | 'save';
  at: string;
  sections: number;
  builtIn: boolean;
  current: boolean;
  previewUrl: string;
}

const LABELS: Record<Entry['label'], string> = {
  original: 'التصميم الأصلي',
  publish: 'نشر تصميم جديد',
  rollback: 'رجوع إلى تصميم سابق',
  reset: 'رجوع إلى التصميم الأصلي',
  restore: 'استعادة نسخة من السجل',
  save: 'تغيير التصميم',
};

const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const iconBtn =
  'motion-micro motion-press inline-flex items-center gap-1 h-8 px-2 rounded-control text-xs border border-[#C8C8C8] bg-white text-[#333333] cursor-pointer disabled:opacity-50';

/**
 * Every design the store showed, newest first (owner 2026-12-08): preview any of them on the store
 * with its real data, then go back to it. Going back is itself a new entry, so nothing is lost.
 */
export function DesignHistoryCard({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [list, setList] = useState<Entry[] | null>(null);
  const [asking, setAsking] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setList((await api<{ data: Entry[] }>('GET', '/admin/theme/history')).data);
    } catch (e) {
      setList([]);
      notify.error('تعذّر تحميل سجل التعديلات', { description: errorMessage(e) });
    }
  }, []);
  useEffect(() => void reload(), [reload, version]);

  const restore = async (e: Entry) => {
    setAsking(null);
    setBusy(true);
    try {
      await api('POST', `/admin/theme/history/${e.id}/restore`);
      notify.success('عاد المتجر إلى هذه النسخة');
    } catch (err) {
      notify.error('تعذّر الرجوع إلى هذه النسخة', { description: errorMessage(err) });
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  return (
    <Card icon={History} title="سجل التعديلات" description="كل تصميم ظهر به المتجر وتاريخه. عاين أي نسخة على متجرك قبل الرجوع إليها.">
      {list === null ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : list.length === 0 ? (
        <p className="text-xs text-[#555555]">لم يتغير تصميم المتجر بعد. يظهر هنا كل تغيير بتاريخه.</p>
      ) : (
        <DetailsTable
          headers={['التاريخ', 'التغيير', 'التصميم', 'معاينة', 'الرجوع إليها']}
          rows={list.map((e) => [
            timeFmt.format(new Date(e.at)),
            e.label === 'original' && !e.builtIn ? 'التصميم قبل بدء السجل' : (LABELS[e.label] ?? e.label),
            e.current ? 'المنشور الآن' : e.builtIn ? 'التصميم الأصلي للمتجر' : `${e.sections} قسم`,
            <a key="p" href={e.previewUrl} target="_blank" rel="noopener noreferrer" className={iconBtn}>
              <Eye className="w-3.5 h-3.5" />
              معاينة
            </a>,
            e.current ? (
              <span key="r" className="text-[#737373]">
                الحالية
              </span>
            ) : (
              <button key="r" type="button" className={iconBtn} disabled={busy} onClick={() => setAsking(e)}>
                <RotateCcw className="w-3.5 h-3.5" />
                رجوع
              </button>
            ),
          ])}
        />
      )}
      <ConfirmDialog
        open={asking !== null}
        title="الرجوع إلى هذه النسخة"
        description={asking ? `يظهر المتجر للعملاء بتصميم ${timeFmt.format(new Date(asking.at))} فورًا. يبقى التصميم الحالي في السجل، ويمكن الرجوع إليه.` : ''}
        confirmLabel="الرجوع إلى هذه النسخة"
        doneMessage={false}
        onConfirm={() => asking && void restore(asking)}
        onCancel={() => setAsking(null)}
      />
    </Card>
  );
}
