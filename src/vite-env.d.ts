/// <reference types="vite/client" />

interface Window {
  /** Fetches the files of the app again, then reloads (index.html). */
  repairAssets?: (force?: boolean) => boolean;
}
