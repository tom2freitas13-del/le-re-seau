// Replaces the Supabase client in the build-time rendering (vite.config.ts):
// pages get their data from the prerender script, never from a live query.
export const supabase = new Proxy({}, {
  get(_target, name) { throw new Error(`supabase.${String(name)} called while prerendering`); },
});
