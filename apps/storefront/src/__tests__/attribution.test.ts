import { beforeEach, describe, expect, it, vi } from 'vitest';

// Node has no browser: a tiny window, document and localStorage, enough for the ad source module.
const store = new Map<string, string>();
const page = { href: '', pathname: '/sam', origin: 'https://cocoorders.com' };
const doc = { cookie: '', referrer: '' };
vi.stubGlobal('window', { location: page });
vi.stubGlobal('document', doc);
let storageRefuses = false;
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (storageRefuses) throw new Error('private mode');
    store.set(k, v);
  },
});

const { captureAttribution, currentAttribution } = await import('../coco/attribution');
const open = (query: string, referrer = '') => {
  page.href = `https://cocoorders.com/sam${query}`;
  doc.referrer = referrer;
  captureAttribution();
};

describe('ad source of a visit', () => {
  beforeEach(() => {
    store.clear();
    doc.cookie = '';
  });

  it('keeps the campaign and builds the Meta click id', () => {
    open('?utm_source=facebook&utm_campaign=sale&fbclid=abc');
    const a = currentAttribution();
    expect(a).toMatchObject({ source: 'facebook', campaign: 'sale', fbclid: 'abc', landingPage: 'https://cocoorders.com/sam' });
    expect(a.fbc).toMatch(/^fb\.1\.\d+\.abc$/);
  });

  it('a plain visit never replaces an ad visit, a later ad does', () => {
    open('?gclid=g1');
    open('', 'https://google.com/');
    expect(currentAttribution().gclid).toBe('g1');
    open('?ttclid=t1');
    expect(currentAttribution()).toMatchObject({ ttclid: 't1' });
    expect(currentAttribution().gclid).toBeUndefined();
  });

  it('a first plain visit keeps an outside referrer only', () => {
    open('', 'https://cocoorders.com/sam/cart');
    expect(currentAttribution().referrer).toBeUndefined();
    store.clear();
    open('', 'https://instagram.com/');
    expect(currentAttribution().referrer).toBe('https://instagram.com/');
  });

  it('forgets a source after 30 days', () => {
    open('?gclid=g1');
    const [k, v] = [...store.entries()][0];
    store.set(k, JSON.stringify({ ...JSON.parse(v), at: Date.now() - 31 * 86400000 }));
    expect(currentAttribution().gclid).toBeUndefined();
  });

  it('reads the platform cookies, even a broken one', () => {
    doc.cookie = '_fbp=fb.1.1.2; _ga=GA1.1.111.222; _ttp=%E0%A4%A';
    expect(currentAttribution()).toMatchObject({ fbp: 'fb.1.1.2', gaClientId: '111.222', ttp: '%E0%A4%A' });
  });

  it('still sends the source when storage refuses the write (private mode)', () => {
    storageRefuses = true;
    try {
      open('?utm_source=tiktok&ttclid=t9');
      expect(currentAttribution()).toMatchObject({ source: 'tiktok', ttclid: 't9' });
    } finally {
      storageRefuses = false;
    }
  });

  it('cuts very long values', () => {
    open(`?utm_campaign=${'x'.repeat(400)}`);
    expect(currentAttribution().campaign).toHaveLength(300);
  });
});
