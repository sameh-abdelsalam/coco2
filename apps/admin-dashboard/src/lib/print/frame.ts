import fontRegular from '../../assets/fonts/thmanyah-sans/thmanyahsans-Regular.woff2?url';
import fontMedium from '../../assets/fonts/thmanyah-sans/thmanyahsans-Medium.woff2?url';

/**
 * Prints a document through a hidden frame on the same page (never blocked like a popup) with the
 * browser's own print, which reaches every installed printer, thermal or office, and "Save as PDF".
 */

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export { esc };

/** Base styles: the dashboard font, Thmanyah Sans from the owner's own files (the same ones the
 * app uses, bundled by Vite), Regular, Medium for emphasis, black only (thermal printers), exact colors. */
const base = (page: string) => `
  @font-face { font-family: 'Thmanyah Sans'; src: url('${fontRegular}') format('woff2'); font-weight: 400; font-display: block; }
  @font-face { font-family: 'Thmanyah Sans'; src: url('${fontMedium}') format('woff2'); font-weight: 500; font-display: block; }
  @page { size: ${page}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: 'Thmanyah Sans', Tahoma, Arial, sans-serif; font-weight: 400; font-synthesis: none; color: #000; direction: rtl;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  b, strong, th, h1, h2 { font-weight: 500; }
  .num { direction: ltr; unicode-bidi: embed; }
  svg { display: block; }
`;

/** Renders the document in a hidden frame and opens the print window; resolves once printing closes. */
export function printDocument(title: string, page: string, css: string, body: string): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(
      `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${base(page)}${css}</style></head><body>${body}</body></html>`,
    );
    doc.close();
    const win = frame.contentWindow!;
    const cleanup = () => frame.isConnected && frame.remove();
    // Wait for the font and images so nothing prints in a fallback font or blank.
    // Never longer than 5 s: an image that neither loads nor fails (a slow logo) used to keep the
    // print button loading for ever (third live review, H-13).
    const ready = Promise.race([
      (doc.fonts?.ready ?? Promise.resolve()).then(() =>
        Promise.all([...doc.images].map((img) => (img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r)))))),
      ),
      new Promise((r) => setTimeout(r, 5000)),
    ]);
    ready.then(() => {
      win.addEventListener('afterprint', () => setTimeout(cleanup, 1000), { once: true });
      win.focus();
      win.print();
      // The work goes on once the print window is asked for; some browsers never fire afterprint.
      setTimeout(cleanup, 60000);
      resolve();
    });
  });
}

/** Prints a ready PDF (a shipping company's own waybill) through the same hidden frame. */
export function printPdf(pdf: Blob): void {
  const url = URL.createObjectURL(pdf);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  frame.src = url;
  // Removed after a minute whether or not the PDF ever loaded (a frame that never fires onload stayed).
  const cleanup = () => {
    if (!frame.isConnected) return;
    frame.remove();
    URL.revokeObjectURL(url);
  };
  let loaded = false;
  frame.onload = () => {
    loaded = true;
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(cleanup, 60000); // counted from the print window, not from the start
  };
  setTimeout(() => !loaded && cleanup(), 60000);
  document.body.appendChild(frame);
}
