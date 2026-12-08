import { useCallback, useEffect, useState } from 'react';
import { Eye, LayoutTemplate, RotateCcw, Send, Store, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/data-table';
import { StatusNote } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

interface DraftState {
  draft: { savedAt: string; previewUrl: string; previewUntil: string; sections: number } | null;
  hasPrevious: boolean;
  hasLive: boolean;
}

const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const primaryBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] cursor-pointer disabled:opacity-50';
const plainBtn =
  'motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs border border-[#C8C8C8] bg-white text-[#333333] cursor-pointer disabled:opacity-50';

type Action = 'publish' | 'discard' | 'rollback' | 'reset';

const CONFIRM: Record<Action, { title: string; description: string; label: string; destructive?: boolean; done: string }> = {
  publish: {
    title: 'نشر التصميم الجديد',
    description: 'يظهر التصميم الجديد لكل العملاء فورًا. يبقى التصميم الحالي محفوظًا، ويمكن الرجوع إليه بضغطة واحدة.',
    label: 'نشر التصميم',
    done: 'نُشر التصميم الجديد على المتجر',
  },
  discard: {
    title: 'حذف المسودة',
    description: 'تُحذف المسودة ورابط معاينتها، ويبقى المتجر كما هو.',
    label: 'حذف المسودة',
    destructive: true,
    done: 'حُذفت المسودة',
  },
  rollback: {
    title: 'الرجوع إلى التصميم السابق',
    description: 'يعود المتجر إلى التصميم الذي كان منشورًا قبل الحالي. يمكن التراجع عن ذلك بالضغطة نفسها.',
    label: 'الرجوع إلى التصميم السابق',
    done: 'عاد المتجر إلى التصميم السابق',
  },
  reset: {
    title: 'الرجوع إلى التصميم الأصلي',
    description: 'يعود المتجر إلى تصميمه الأصلي كاملًا، ويُحفظ التصميم الحالي، ويمكن استعادته من «الرجوع إلى التصميم السابق».',
    label: 'الرجوع إلى التصميم الأصلي',
    done: 'عاد المتجر إلى تصميمه الأصلي',
  },
};

/**
 * A design an AI tool saved never reaches customers by itself (owner 2026-12-08): it waits here as
 * a draft with a preview link on the store's real data, until the merchant publishes or deletes it.
 * Publishing keeps the replaced design, so one click brings it back.
 */
/** version: re-read when the history card changed the design; onChanged: tell it after an action. */
export function DesignDraftCard({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [state, setState] = useState<DraftState | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Action | null>(null);

  const reload = useCallback(async () => {
    try {
      setState(await api<DraftState>('GET', '/admin/theme/draft'));
    } catch (e) {
      setState({ draft: null, hasPrevious: false, hasLive: false });
      notify.error('تعذّر تحميل حالة التصميم', { description: errorMessage(e) });
    }
  }, []);
  useEffect(() => void reload(), [reload, version]);

  const preview = async () => {
    if (!state?.draft) return;
    let url = state.draft.previewUrl;
    // An expired link is renewed first, so the button always opens the draft.
    if (new Date(state.draft.previewUntil).getTime() < Date.now()) {
      try {
        url = (await api<{ previewUrl: string }>('POST', '/admin/theme/draft/preview')).previewUrl;
        void reload();
      } catch (e) {
        return notify.error('تعذّر تجهيز رابط المعاينة', { description: errorMessage(e) });
      }
    }
    window.open(url, '_blank', 'noopener');
  };

  const run = async (a: Action) => {
    setAsking(null);
    setBusy(true);
    try {
      if (a === 'publish') await api('POST', '/admin/theme/draft/publish');
      if (a === 'discard') await api('DELETE', '/admin/theme/draft');
      if (a === 'rollback') await api('POST', '/admin/theme/rollback');
      if (a === 'reset') await api('POST', '/admin/theme/reset');
      notify.success(CONFIRM[a].done);
    } catch (e) {
      notify.error('تعذّر تنفيذ الإجراء', { description: errorMessage(e) });
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  if (!state)
    return (
      <Card icon={LayoutTemplate} title="تصميم المتجر" description="التصميمات الجديدة تنتظر موافقتك قبل أن يراها العملاء.">
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      </Card>
    );
  if (!state.draft && !state.hasPrevious && !state.hasLive) return null;

  const d = state.draft;
  return (
    <Card icon={LayoutTemplate} title="تصميم المتجر" description="التصميمات الجديدة تنتظر موافقتك قبل أن يراها العملاء.">
      {d ? (
        <div className="space-y-3">
          <StatusNote tone="waiting" text={`تصميم جديد ينتظر موافقتك، حُفظ ${timeFmt.format(new Date(d.savedAt))}. العملاء يرون التصميم الحالي حتى تنشره.`} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={plainBtn} disabled={busy} onClick={() => void preview()}>
              <Eye className="w-3.5 h-3.5" />
              معاينة على المتجر
            </button>
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => setAsking('publish')}>
              <Send className="w-3.5 h-3.5" />
              نشر التصميم
            </button>
            <button type="button" className={plainBtn} disabled={busy} onClick={() => setAsking('discard')}>
              <Trash2 className="w-3.5 h-3.5" />
              حذف المسودة
            </button>
          </div>
        </div>
      ) : (
        <StatusNote tone="success" text="لا يوجد تصميم جديد ينتظر موافقتك." />
      )}
      {state.hasPrevious && (
        <button type="button" className={plainBtn} disabled={busy} onClick={() => setAsking('rollback')}>
          <RotateCcw className="w-3.5 h-3.5" />
          الرجوع إلى التصميم السابق
        </button>
      )}
      {state.hasLive && (
        <button type="button" className={plainBtn} disabled={busy} onClick={() => setAsking('reset')}>
          <Store className="w-3.5 h-3.5" />
          الرجوع إلى التصميم الأصلي
        </button>
      )}
      <ConfirmDialog
        open={asking !== null}
        title={asking ? CONFIRM[asking].title : ''}
        description={asking ? CONFIRM[asking].description : ''}
        confirmLabel={asking ? CONFIRM[asking].label : ''}
        destructive={asking ? CONFIRM[asking].destructive : false}
        doneMessage={false}
        onConfirm={() => asking && void run(asking)}
        onCancel={() => setAsking(null)}
      />
    </Card>
  );
}
