import { useNavigate } from 'react-router-dom';
import { StatusNote } from '@/components/data-table';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import type { ActionLink, ActionNeed } from '@/types';

/** CoCo Orders support on WhatsApp (the intro site's number, `apps/landing-site/src/content.ts`). */
const SUPPORT_WHATSAPP = 'https://wa.me/201035036657';
/** The words of a support action that open the chat (server `sendFixes`, fix "support"). */
const SUPPORT_TEXT = 'دعم كوكو أوردرز';

const linkCls = 'underline underline-offset-2 font-medium cursor-pointer';

/** A line whose `link.text` part opens the link: a dashboard page in place, Meta's pages in a new tab. */
function Linked({ line, link }: { line: string; link?: ActionLink }) {
  const navigate = useNavigate();
  const at = link ? line.indexOf(link.text) : -1;
  if (!link || at < 0) return <>{line}</>;
  const part = link.to.startsWith('https://') ? (
    <a href={link.to} target="_blank" rel="noreferrer" className={linkCls}>
      {link.text}
    </a>
  ) : (
    <button type="button" onClick={() => navigate(link.to)} className={linkCls}>
      {link.text}
    </button>
  );
  return (
    <>
      {line.slice(0, at)}
      {part}
      {line.slice(at + link.text.length)}
    </>
  );
}

/**
 * Why an order shows «يحتاج إجراء» and what to do (server `ActionNeed`, owner 2026-12-17): the
 * problem and the action in one red note, links inside the words, CoCo Orders support's WhatsApp
 * next to the action when the merchant cannot fix it alone, and a small hint under it.
 */
export function ActionNeedNote({ need }: { need: ActionNeed }) {
  return (
    <div className="space-y-1">
      <StatusNote
        tone="danger"
        text={
          <>
            {need.problem}
            {'\n'}
            <span className="font-medium">المطلوب: </span>
            <Linked line={need.action} link={need.support ? { text: SUPPORT_TEXT, to: SUPPORT_WHATSAPP } : need.link} />
            {need.support && (
              <a href={SUPPORT_WHATSAPP} target="_blank" rel="noreferrer" aria-label="واتساب دعم كوكو أوردرز" className="ms-1 inline-flex align-middle">
                <WhatsAppIcon className="w-[1em] h-[1em]" />
              </a>
            )}
          </>
        }
      />
      {need.hint && (
        <p className="text-[11px] text-[var(--c-muted)]">
          <Linked line={need.hint} link={need.hintLink} />
        </p>
      )}
    </div>
  );
}

/** Under a new order of a store that confirms by hand (owner 2026-12-17): a small tip, not a problem. */
export function AutoConfirmTip() {
  return (
    <p className="text-[11px] text-[var(--c-muted)]">
      <Linked
        line="لإرسال رسالة التأكيد على واتساب تلقائيًا مع كل طلب، فعّل الإرسال التلقائي من «رسائل التأكيد والتذكير»."
        link={{ text: 'رسائل التأكيد والتذكير', to: '/settings/confirmation' }}
      />
    </p>
  );
}
