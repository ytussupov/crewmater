export interface Tx { q<T = Record<string, any>>(sql: string, args?: unknown[]): Promise<T[]> }
/** Runs f in one transaction as the restricted role, seeing one workspace only. */
export interface Db { tx<T>(workspaceId: string, f: (t: Tx) => Promise<T>): Promise<T>; system<T>(f: (t: Tx) => Promise<T>): Promise<T> }
type Raw = { transaction<T>(f: (t: { query(sql: string, args?: any[]): Promise<{ rows: any[] }> }) => Promise<T>): Promise<T> };
export const database = (raw: Raw): Db => {
  const wrap = (t: { query(sql: string, args?: any[]): Promise<{ rows: any[] }> }): Tx => ({ q: async (sql, args) => (await t.query(sql, args)).rows });
  return {
    tx: (ws, f) => raw.transaction(async t => { await t.query(`select set_config('app.workspace_id', $1, true)`, [ws]); await t.query('set local role sc_app'); return f(wrap(t)); }) as any,
    system: f => raw.transaction(t => f(wrap(t))) as any, // only for routing: installations, inbound events, due jobs
  };
};
export const audit = (t: Tx, ws: string, actor: string, action: string, target: string, meta: unknown = {}) => t.q(`insert into audit_log (workspace_id, actor, action, target, meta) values ($1,$2,$3,$4,$5)`, [ws, actor, action, target, JSON.stringify(meta)]);
