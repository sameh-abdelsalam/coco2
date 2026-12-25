import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronsRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { coco, CocoError } from '../../coco/client';
import { solveWork } from './check-work';
import './order-check.css';

interface Puzzle {
  id: string;
  picture: string;
  piece: string;
  /** The piece's row, in the picture's 300 x 150 units. */
  top: number;
  workBits: number;
}

const MAX = 256; // the piece's last place, in the same units
const PICTURES = 3; // failed this many: the order goes on without it
const LIVES_MS = 110_000; // the server keeps a picture 2 minutes
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The buyer puts a piece in its place (owner, 2026-12-25); only an order the server doubts asks for
 * it. Nothing here ever stops an order: failing, closing, waiting too long or a lost connection all
 * end in 'skipped', and the server then keeps the order for the merchant's review.
 */
export function askOrderCheck(cartId: string): Promise<'ask' | 'skipped'> {
  return new Promise((resolve) => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const done = (result: 'ask' | 'skipped') => {
      root.unmount();
      host.remove();
      resolve(result);
    };
    root.render(<OrderCheck cartId={cartId} light={storeIsLight()} onDone={done} />);
  });
}

/** A light theme gets the light look: read from the order form's own surface color. */
function storeIsLight(): boolean {
  const probe = document.createElement('i');
  probe.style.color = 'var(--coco-surface)';
  (document.querySelector('[data-coco-part="order-form"]') ?? document.body).append(probe);
  const [r = 0, g = 0, b = 0] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? []).map(Number);
  probe.remove();
  return r * 0.3 + g * 0.6 + b * 0.1 > 140;
}

function OrderCheck({ cartId, light, onDone }: { cartId: string; light: boolean; onDone: (result: 'ask' | 'skipped') => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const work = useRef<Promise<string>>(Promise.resolve(''));
  const failed = useRef(0);
  const byKey = useRef(false);
  const ended = useRef(false);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [x, setX] = useState(0);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState<{ text: string; tone?: 'good' | 'bad' }>({ text: '' });

  const finish = useCallback(
    async (result: 'ask' | 'skipped', pause = 0) => {
      if (ended.current) return;
      ended.current = true;
      await wait(pause);
      dialog.current?.classList.add('is-closing');
      await wait(calm() ? 0 : 260);
      onDone(result);
    },
    [onDone],
  );

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const p = await coco.post<Puzzle>(`/carts/${cartId}/check`, { light });
      work.current = solveWork(p.id, p.workBits);
      work.current.catch(() => undefined); // told when the answer needs it
      setPuzzle(p);
      setBusy(false);
    } catch {
      finish('skipped');
    }
  }, [cartId, light, finish]);

  useEffect(() => {
    try {
      dialog.current?.showModal();
    } catch {
      finish('skipped'); // a browser too old for dialogs: the order goes on
      return;
    }
    load();
  }, [load, finish]);

  // A picture left alone until it ends never keeps the order waiting.
  useEffect(() => {
    if (!puzzle) return;
    const t = setTimeout(() => finish('skipped'), LIVES_MS);
    return () => clearTimeout(t);
  }, [puzzle, finish]);

  /** The piece and the bar slide back to the start, then a new picture comes. */
  const next = async (from: number) => {
    setBusy(true);
    const start = performance.now();
    while (!calm() && from > 0) {
      const left = 1 - (performance.now() - start) / 250;
      if (left <= 0) break;
      setX(Math.round(from * left * left));
      await new Promise(requestAnimationFrame);
    }
    setX(0);
    await load();
  };

  const submit = async (value: number) => {
    if (!puzzle || busy || ended.current || value === 0) return;
    setBusy(true);
    try {
      const answer = await coco.post<{ passed: boolean; left: number }>(`/carts/${cartId}/check/${puzzle.id}`, { x: value, nonce: await work.current });
      if (answer.passed) {
        setMessage({ text: 'تم التحقق.', tone: 'good' });
        return finish('ask', 500);
      }
      if (answer.left > 0) {
        setMessage({ text: 'لم تكتمل الصورة، حاول مرة أخرى.', tone: 'bad' });
        setBusy(false);
        return;
      }
      if (++failed.current >= PICTURES) return finish('skipped');
      setMessage({ text: 'لم تكتمل الصورة، هذه صورة جديدة.', tone: 'bad' });
      await next(value);
    } catch (err) {
      if (err instanceof CocoError && err.code === 'check_ended') await next(value);
      else finish('skipped');
    }
  };

  // The browser's own "change" comes once, when the piece is let go; the arrow keys send it at every
  // step, so the keyboard answers with Enter.
  const letGo = useRef(submit);
  letGo.current = submit;
  useEffect(() => {
    const el = range.current;
    const onChange = () => {
      if (!byKey.current && el) letGo.current(Number(el.value));
    };
    el?.addEventListener('change', onChange);
    return () => el?.removeEventListener('change', onChange);
  }, []);

  return (
    <dialog
      ref={dialog}
      className={`coco-check${light ? ' is-light' : ''}`}
      aria-labelledby="coco-check-title"
      onCancel={(e) => {
        e.preventDefault();
        finish('skipped');
      }}
    >
      <div className="coco-check__head">
        <span className="coco-check__icon">
          <ShieldCheck size={18} aria-hidden="true" />
        </span>
        <div>
          <h2 id="coco-check-title">خطوة تحقق سريعة</h2>
          <p>ضع القطعة في مكانها لإتمام الطلب</p>
        </div>
        <button
          type="button"
          className="coco-check__new"
          aria-label="صورة أخرى"
          title="صورة أخرى"
          disabled={busy}
          onClick={() => {
            setMessage({ text: '' });
            next(x);
          }}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="coco-check__body">
        <div className="coco-check__picture">
          {puzzle && (
            <>
              <img src={puzzle.picture} alt="صورة بها مكان فارغ لقطعة" style={{ inset: 0, width: '100%', height: '100%' }} />
              <img src={puzzle.piece} alt="" style={{ left: `${((x - 2) / 300) * 100}%`, top: `${((puzzle.top - 2) / 150) * 100}%`, width: '16%' }} />
            </>
          )}
        </div>
        <div className="coco-check__track">
          {x === 0 && <span className="coco-check__tip">اسحب لتحريك القطعة</span>}
          <div className="coco-check__bar" style={{ width: `calc(48px + ${x / MAX} * (100% - 48px))` }}>
            <ChevronsRight size={22} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
          </div>
          <input
            ref={range}
            type="range"
            min={0}
            max={MAX}
            value={x}
            aria-label="تحريك القطعة بالأسهم، ثم Enter للتأكيد"
            onPointerDown={() => (byKey.current = false)}
            onKeyDown={(e) => {
              byKey.current = true;
              if (e.key === 'Enter') submit(x);
            }}
            onChange={(e) => {
              if (!busy) setX(Number(e.target.value));
            }}
          />
        </div>
        <p role="status" className={`coco-check__message${message.tone ? ` is-${message.tone}` : ''}`}>
          {message.text}
        </p>
        <button type="button" className="coco-check__skip" onClick={() => finish('skipped')}>
          إكمال الطلب بدون الصورة
        </button>
        <div className="coco-check__logo">
          <b>كوكو</b> أوردرز
        </div>
      </div>
    </dialog>
  );
}
