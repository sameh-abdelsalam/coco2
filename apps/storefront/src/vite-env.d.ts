/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The coco API address, for example https://cocoorders.com/api/v1 (default /api/v1). */
  readonly VITE_COCO_API_URL?: string;
  /** The store's public key (pk_live_...) from Settings > ربط المتجر in the coco dashboard. */
  readonly VITE_COCO_STORE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.jpg' {
  const src: string;
  export default src;
}

declare module '*.png' {
  const src: string;
  export default src;
}

declare module '*.svg' {
  const src: string;
  export default src;
}

interface Window {
  /** The store of this address, written in the page by the server (internal/seo WithStore). */
  cocoStore?: { name: string; slug: string; publicKey: string };
  /** The first reads index.html started before the app's code arrived. */
  cocoReads?: Record<string, Promise<Response>>;
}
