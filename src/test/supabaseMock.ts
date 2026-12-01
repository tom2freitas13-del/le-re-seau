// Faux client Supabase pour les tests de composants : enregistre chaque appel
// et renvoie une réponse choisie par clé ("table:operation" ou "rpc:nom").
// Usage :
//   const sb = createSupabaseMock();
//   vi.mock('@/integrations/supabase/client', () => ({ supabase: sb.client }));
//   sb.responses['zones:insert'] = { data: { id: 'z1' }, error: null };

export type MockCall = { kind: 'rpc' | 'from'; name: string; op: string; args: unknown[] };
export type MockResponse = { data: unknown; error: unknown; count?: number };

export function createSupabaseMock() {
  const calls: MockCall[] = [];
  const responses: Record<string, MockResponse> = {};

  const from = (table: string) => {
    let op = 'select';
    const chain: Record<string, unknown> = {};
    const record = (method: string) => (...args: unknown[]) => {
      if (['insert', 'update', 'delete', 'upsert'].includes(method)) op = method;
      calls.push({ kind: 'from', name: table, op: method, args });
      return chain;
    };
    for (const m of ['select', 'insert', 'update', 'delete', 'upsert', 'eq', 'neq', 'in', 'is', 'not', 'ilike', 'gt', 'gte', 'lt', 'order', 'limit', 'filter', 'or', 'single', 'maybeSingle']) {
      chain[m] = record(m);
    }
    chain.then = (resolve?: (v: unknown) => void) => resolve?.(responses[`${table}:${op}`] ?? { data: [], error: null });
    return chain;
  };

  const channel = () => {
    const ch: Record<string, unknown> = {};
    ch.on = () => ch;
    ch.subscribe = () => ch;
    return ch;
  };

  const client = {
    from,
    rpc: (name: string, args?: unknown) => {
      calls.push({ kind: 'rpc', name, op: 'rpc', args: [args] });
      return Promise.resolve(responses[`rpc:${name}`] ?? { data: [], error: null });
    },
    channel,
    removeChannel: () => undefined,
  };

  const reset = () => {
    calls.length = 0;
    for (const k of Object.keys(responses)) delete responses[k];
  };

  return { client, calls, responses, reset };
}

// Instance partagée au sein d'un fichier de test (vi.mock est remonté avant
// les imports : la fabrique du mock et le test récupèrent la même instance) :
//   vi.mock('@/integrations/supabase/client', async () => ({
//     supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
//   }));
export const sharedSupabaseMock = createSupabaseMock();
