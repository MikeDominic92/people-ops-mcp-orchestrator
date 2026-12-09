/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_MODE?: 'browser' | 'api';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
