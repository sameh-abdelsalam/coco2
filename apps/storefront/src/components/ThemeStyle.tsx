// The design's CSS on every store page (GET /storefront/theme), and the preview banner when a
// preview link opened the store. The CSS is checked on the server: it loads nothing from outside
// the platform and carries no scripts.

import React, { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { koko } from '../koko/client';
import { withPreview, previewToken } from '../koko/preview';

interface Theme {
  style: string;
  preview?: 'draft' | 'expired';
}

export const ThemeStyle: React.FC = () => {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    let alive = true;
    koko.get<Theme>(withPreview('/theme')).then(
      (t) => alive && setTheme(t),
      () => alive && setTheme({ style: '', preview: previewToken ? 'expired' : undefined }),
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!theme?.style) return;
    const el = document.createElement('style');
    el.setAttribute('data-koko-theme', '');
    el.textContent = theme.style;
    document.head.appendChild(el); // last in head, so the design wins over the store's own styles
    return () => el.remove();
  }, [theme?.style]);

  useEffect(() => {
    if (theme?.preview !== 'draft') return;
    // Room under the page for the banner, so it covers no button.
    document.body.style.paddingBottom = '40px';
    // The tab says it too, so a preview is never taken for the live store.
    const title = () => !document.title.startsWith('معاينة | ') && (document.title = 'معاينة | ' + document.title);
    title();
    const watch = new MutationObserver(title);
    watch.observe(document.querySelector('title') || document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      document.body.style.paddingBottom = '';
      watch.disconnect();
    };
  }, [theme?.preview]);

  if (!theme?.preview) return null;
  return (
    <div dir="rtl" data-koko-part="preview-banner" className="fixed bottom-0 inset-x-0 z-[100] flex items-center justify-center gap-2 bg-[#0F9D58] px-4 py-2 text-sm text-white">
      <Eye className="size-4" />
      {theme.preview === 'draft'
        ? 'معاينة تصميم غير منشور. العملاء يرون التصميم الحالي حتى يُنشر من لوحة التحكم.'
        : 'انتهى رابط المعاينة. اطلب رابطًا جديدًا من لوحة التحكم. يظهر الآن التصميم المنشور.'}
    </div>
  );
};
