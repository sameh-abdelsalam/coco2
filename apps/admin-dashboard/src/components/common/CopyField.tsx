import { Check, Copy } from 'lucide-react';
import { cn } from 'cn';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { inputCls } from './form';

/** Read-only left-to-right value (a link or an ID) with a copy button next to it. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const { copy, isCopied } = useCopyToClipboard();
  const copied = isCopied();
  return (
    <div className="flex gap-2">
      <input
        readOnly
        value={value}
        aria-label={label}
        dir="ltr"
        className={cn(inputCls, 'text-right font-mono', 'bg-[#F8F8F8] text-xs')}
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        onClick={() => copy(value)}
        className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 rounded-control border border-[#E6E6E6] bg-white text-xs font-bold text-[#333333] hover:bg-[#F2F2F2] cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-[#E60000]" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'تم النسخ' : 'نسخ'}
      </button>
    </div>
  );
}
