/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RGS_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
