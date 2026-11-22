/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the pack API. Defaults to `/api` when unset. */
  readonly VITE_API_BASE?: string;
  /**
   * Address of the Séance Tutor app. When it is empty or unset, the results screen has no
   * "Try Séance Tutor" button (requirements 18.9, 18.10).
   */
  readonly VITE_SEANCE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
