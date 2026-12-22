// Conexão com o banco de dados.
// - Com DATABASE_URL (Neon no Render): usa PostgreSQL de verdade via "pg".
// - Sem DATABASE_URL (só no seu computador): usa um PostgreSQL de teste
//   em memória (PGlite). Tudo some quando o servidor desliga.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');

let impl = null;

const cleanNeonUrl = (raw) => {
  // O Neon entrega a URL com ?sslmode=require&channel_binding=require.
  // Removemos esses parâmetros e ligamos o SSL direto no driver.
  const u = new URL(raw);
  u.searchParams.delete('sslmode');
  u.searchParams.delete('channel_binding');
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  return { connectionString: u.toString(), ssl: isLocal ? false : { rejectUnauthorized: true } };
};

export const initDb = async () => {
  const url = (process.env.DATABASE_URL || '').trim();

  if (url) {
    const { default: pg } = await import('pg');
    const { connectionString, ssl } = cleanNeonUrl(url);
    const pool = new pg.Pool({ connectionString, ssl, max: 5, idleTimeoutMillis: 30000 });
    pool.on('error', (err) => console.error('[db] erro inesperado no pool:', err.message));
    impl = {
      kind: 'neon',
      query: async (text, params = []) => {
        const r = await pool.query(text, params);
        return { rows: r.rows, rowCount: r.rowCount };
      },
      exec: (sql) => pool.query(sql)
    };
  } else {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('DATABASE_URL não foi definida. Configure a variável de ambiente no Render.');
    }
    let PGlite;
    try {
      ({ PGlite } = await import('@electric-sql/pglite'));
    } catch {
      throw new Error('Sem DATABASE_URL e sem o banco de teste. Rode "npm install" ou defina DATABASE_URL.');
    }
    const lite = new PGlite();
    impl = {
      kind: 'memória (teste)',
      query: async (text, params = []) => {
        const r = await lite.query(text, params);
        return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
      },
      exec: (sql) => lite.exec(sql)
    };
    console.warn('[db] DATABASE_URL vazia: usando banco de TESTE em memória (os dados somem ao reiniciar).');
  }

  await impl.exec(schemaSql);
  console.log('[db] conectado (' + impl.kind + ') e tabelas prontas.');
};

export const query = (text, params) => {
  if (!impl) throw new Error('Banco ainda não iniciado');
  return impl.query(text, params);
};
