/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react()],
  resolve: {
    alias: [
      // Build-time rendering of the public pages (src/prerender).
      ...(isSsrBuild ? [{ find: "@/integrations/supabase/client", replacement: path.resolve(__dirname, "./src/prerender/supabaseStub.ts") }] : []),
      { find: "@", replacement: path.resolve(__dirname, "./src") },
    ],
  },
  // Files of public/ are only needed once, in dist.
  ...(isSsrBuild ? { publicDir: false as const, ssr: { noExternal: true } } : {}),
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
  },
}));
