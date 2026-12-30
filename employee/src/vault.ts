import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Tx } from './db.ts';
/** In production `keys` comes from a KMS. The key id is stored with each secret, so keys can be rotated. */
export class Vault {
  constructor(private keys: Record<string, Buffer>, private current: string) { if (!keys[current] || Object.values(keys).some(k => k.length !== 32)) throw new Error('Нужен ключ 32 байта'); }
  private aad = (ws: string, connector: string) => Buffer.from(`${ws}\0${connector}`); // a row copied to another workspace will not open
  seal(ws: string, connector: string, secret: string) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.keys[this.current]!, iv); c.setAAD(this.aad(ws, connector)); const d = Buffer.concat([c.update(secret, 'utf8'), c.final()]); return { box: Buffer.concat([iv, c.getAuthTag(), d]), keyId: this.current }; }
  open(ws: string, connector: string, box: Uint8Array, keyId: string) { const b = Buffer.from(box), k = this.keys[keyId]; if (!k) throw new Error('Ключ шифрования не найден'); const d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAAD(this.aad(ws, connector)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
  async save(t: Tx, ws: string, connector: string, secret: string, scopes: string[] = []) { const s = this.seal(ws, connector, secret); await t.q(`update oauth_connections set revoked_at = now() where connector = $1 and revoked_at is null`, [connector]); await t.q(`insert into oauth_connections (workspace_id, connector, secret_box, key_id, scopes) values ($1,$2,$3,$4,$5)`, [ws, connector, s.box, s.keyId, scopes]); }
  async load(t: Tx, ws: string, connector: string) { const [r] = await t.q(`select secret_box, key_id from oauth_connections where connector = $1 and revoked_at is null and (expires_at is null or expires_at > now())`, [connector]); return r ? this.open(ws, connector, r.secret_box, r.key_id) : null; }
}
