/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The koko API address, for example https://kokoorders.online/api/v1 (default /api/v1). */
  readonly VITE_KOKO_API_URL?: string;
  /** The store's public key (pk_live_...) from Settings > ربط المتجر in the koko dashboard. */
  readonly VITE_KOKO_STORE_KEY?: string;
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
