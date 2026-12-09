// The AI design guide (owner, 2026-12-09) at cocoorders.com/ai, in the intro site's look. The text is
// the server's own guide (/api/v1/ai/llms.txt, written from the live tool list), so it never drifts.
import { useEffect, useState, type ReactNode } from 'react';

const GUIDE_URL = '/api/v1/ai/llms.txt';

// Inline `code` only; the guide uses no other inline marks.
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`)/).map((part, i) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 1 ? (
      <code key={i} className="font-mono text-[0.85em] bg-[#EAF7F0] text-[#0B5E3B] px-1 rounded">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

/** A small reader for the guide's Markdown: headings, paragraphs, lists and code blocks. */
export function renderGuide(md: string): ReactNode[] {
  const out: ReactNode[] = [];
  const lines = md.split('\n');
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    out.push(
      <Tag key={out.length} className={`${list.ordered ? 'list-decimal' : 'list-disc'} ps-6 space-y-2 text-[#555555] leading-relaxed`}>
        {list.items.map((it, i) => (
          <li key={i}>{inline(it)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      out.push(
        <pre key={out.length} className="bg-[#F4FBF7] border border-[#C8C8C8] rounded p-4 text-xs leading-relaxed whitespace-pre-wrap break-words font-mono">
          {code.join('\n')}
        </pre>,
      );
      continue;
    }
    const h = /^(#{1,3}) (.*)$/.exec(line);
    const li = /^(\d+\.|-) (.*)$/.exec(line);
    if (h) {
      flush();
      const cls =
        h[1].length === 1 ? 'text-3xl md:text-4xl text-[#333333]' : h[1].length === 2 ? 'text-xl text-[#333333] pt-4 pb-2 border-b border-brand/30' : 'text-lg text-[#333333] pt-2';
      const Tag = (['h1', 'h2', 'h3'] as const)[h[1].length - 1];
      out.push(
        <Tag key={out.length} className={cls}>
          {inline(h[2])}
        </Tag>,
      );
    } else if (li) {
      const ordered = li[1] !== '-';
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push(li[2]);
    } else if (line.trim() === '') flush();
    else {
      flush();
      out.push(
        <p key={out.length} className="text-[#555555] leading-relaxed">
          {inline(line)}
        </p>,
      );
    }
  }
  flush();
  return out;
}

export function AiGuidePage() {
  const [md, setMd] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    document.title = 'CoCo Orders: store design for AI tools';
    fetch(GUIDE_URL)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setMd)
      .catch(() => setFailed(true));
  }, []);
  return (
    <div className="page-wrap pb-24">
      <div lang="en" dir="ltr" className="bg-white border border-[#C8C8C8] shadow-sm p-8 md:p-12 text-left space-y-4">
        {md ? (
          renderGuide(md)
        ) : (
          <p className="text-[#737373]">
            {failed ? 'The guide could not be loaded. Plain text: ' : 'Loading the guide...'}
            {failed && (
              <a className="text-brand-dark underline" href={GUIDE_URL}>
                {GUIDE_URL}
              </a>
            )}
          </p>
        )}
        <p className="pt-6 text-sm text-[#737373]">
          For models: the same guide as plain Markdown at{' '}
          <a className="text-brand-dark underline" href={GUIDE_URL}>
            cocoorders.com{GUIDE_URL}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
