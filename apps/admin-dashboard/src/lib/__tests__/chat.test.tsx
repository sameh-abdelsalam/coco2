// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { productMessage } from '@/lib/product-message';
import { wavOf } from '@/lib/voice';
import type { Product } from '@/lib/products-data';

const { sendReply, sendMedia } = vi.hoisted(() => ({ sendReply: vi.fn(), sendMedia: vi.fn() }));
const at = new Date().toISOString();
const chat = { id: 'c1', kind: 'whatsapp', channelName: 'متجر', contactName: 'منى', phone: '01000000000', lastText: 'صورة', lastAt: at, unread: 0, canReply: true };
const message = { direction: 'in', text: '', status: 'received', createdAt: at };
vi.mock('@/lib/api/inbox-api', () => ({
  fetchConversations: vi.fn(async () => ({ data: [], total: 0, pageSize: 30 })),
  fetchConversation: vi.fn(async () => chat),
  fetchThread: vi.fn(async () => [
    { ...message, id: '1', kind: 'image', mediaUrl: 'https://files.test/a.jpg', mediaType: 'image/jpeg' },
    { ...message, id: '2', kind: 'audio', mediaPending: true },
    { ...message, id: '3', kind: 'text', text: 'شاهد https://a.test/x', direction: 'out', status: 'read' },
  ]),
  markRead: vi.fn(async () => undefined),
  sendReply,
  sendMedia,
}));

afterEach(cleanup);
window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;

const variant = (name: string, price: number, stock: number) => ({ id: name, name, sku: '', price, stock });

it("writes a product's details as a message: price, what is in stock, and its page", () => {
  const p: Product = {
    id: 'p1',
    name: 'قميص',
    code: 'A',
    category: '',
    variants: [variant('أحمر', 100, 2), variant('أزرق', 150, 0), variant('أسود', 150, 1)],
    storePage: { shortDescription: 'قطن' },
  };
  expect(productMessage(p, 'shop.test')).toBe('قميص\nالسعر: من 100 ج.م إلى 150 ج.م\nالمتاح: أحمر، أسود\nقطن\nhttps://shop.test/product/p1');
  // A long one is shortened before its link, never through it.
  const long = productMessage({ ...p, storePage: { shortDescription: 'ا'.repeat(400) } }, 'shop.test', 120);
  expect(long.length).toBeLessThanOrEqual(120);
  expect(long.endsWith('...\nhttps://shop.test/product/p1')).toBe(true);
  expect(productMessage(p, 'shop.test', 20)).toBe('');
  const one: Product = { ...p, status: 'draft', storePage: undefined, variants: [{ ...variant('أساسي', 80, 1), compareAtPrice: 100 }] };
  expect(productMessage(one, 'shop.test')).toBe('قميص\nالسعر: 80 ج.م بدلًا من 100 ج.م');
});

it('makes a WAV file of a recording', async () => {
  const wav = wavOf(new Float32Array([0, 1, -2]), 16000);
  expect(wav.type).toBe('audio/wav');
  expect(wav.size).toBe(44 + 6);
});

it('opens the chat a link names in its own window, shows its media, and keeps what was written when sending fails', async () => {
  const { ConversationsView } = await import('@/components/messages/ConversationsView');
  render(
    <MemoryRouter initialEntries={['/messages?c=c1']}>
      <ConversationsView />
    </MemoryRouter>,
  );
  const dialog = await screen.findByRole('dialog');
  expect(dialog.textContent).toContain('منى');
  expect((await screen.findByAltText('صورة')).getAttribute('src')).toBe('https://files.test/a.jpg');
  expect(dialog.textContent).toContain('جارٍ تحميل رسالة صوتية');
  expect(screen.getByRole('link', { name: 'https://a.test/x' })).toBeTruthy();
  expect(screen.getByLabelText('قُرئت')).toBeTruthy();

  // Empty: the button records; with words it sends.
  expect(screen.getByRole('button', { name: 'تسجيل رسالة صوتية' })).toBeTruthy();
  const box = screen.getByLabelText<HTMLTextAreaElement>('نص الرسالة');
  fireEvent.change(box, { target: { value: 'أهلًا' } });
  sendReply.mockRejectedValueOnce(new Error('x')).mockResolvedValue({});
  fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));
  await screen.findByRole('alert');
  expect(box.value).toBe('أهلًا');
  fireEvent.keyDown(box, { key: 'Enter' });
  await waitFor(() => expect(box.value).toBe(''));
  expect(sendReply).toHaveBeenLastCalledWith('c1', 'أهلًا');
  expect(sendMedia).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
