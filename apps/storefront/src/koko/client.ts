// The one door to the koko storefront API. Every call carries the store's public key
// (X-Store-Key); errors come back as KokoError with the API's Arabic message and field errors.

const BASE_URL = (import.meta.env.VITE_KOKO_API_URL || '/api/v1').replace(/\/$/, '');
const STORE_KEY = import.meta.env.VITE_KOKO_STORE_KEY || '';

export class KokoError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const NETWORK_ERROR = 'تعذر الاتصال بالمتجر، تحقق من الإنترنت وحاول مرة أخرى.';

async function request<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Store-Key': STORE_KEY };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/storefront${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new KokoError(0, 'network', NETWORK_ERROR);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new KokoError(
      res.status,
      data?.code || 'error',
      data?.error || 'حدث خطأ غير متوقع، حاول مرة أخرى.',
      data?.fields || {}
    );
  }
  return data as T;
}

export const koko = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
};

/** True when the store was built without a key (nothing can load). */
export const hasStoreKey = () => STORE_KEY !== '';
