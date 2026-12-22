// Servidor do TACOBLOX: entrega o site (pasta public) e a API de contas e jogos.
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { initDb, query } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SESSION_COOKIE = 'tb_session';
const SESSION_DAYS = 30;
const MAX_CODE_BYTES = 900000; // igual ao limite do site
const MAX_BLOCKS = 300;
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,20}$/;
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // o Render fica na frente do app (HTTPS)

// Cabeçalhos básicos de segurança
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Proteção contra CSRF: toda escrita na API precisa ser JSON
// (formulários de outros sites não conseguem mandar JSON com cookie).
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && !req.is('application/json')) {
    return res.status(415).json({ error: 'Envie os dados como JSON.' });
  }
  next();
});

const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 240, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Muitas requisições. Espere um pouquinho.' } });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Muitas tentativas de login. Tente de novo em alguns minutos.' } });
app.use('/api', apiLimiter);

// ---------------------------------------------------------------- utilidades
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const cutChars = (str, max) => Array.from(String(str ?? '')).slice(0, max).join('');
const toMs = (d) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

const publicUser = (row) => ({ id: String(row.id), username: row.username });

const gameFromRow = (row, withCode) => {
  const g = {
    id: row.id,
    title: row.title,
    author: row.author,
    authorUid: String(row.user_id),
    emoji: row.emoji,
    color: row.color,
    description: row.description,
    views: Number(row.views) || 0,
    likes: Number(row.likes) || 0,
    hasBlocks: Boolean(row.has_blocks),
    createdAt: toMs(row.created_at),
    updatedAt: toMs(row.updated_at)
  };
  if (withCode) {
    g.code = row.code;
    g.blocks = Array.isArray(row.blocks) ? row.blocks : [];
    g.hasBlocks = g.blocks.length > 0;
  }
  return g;
};

const GAME_COLUMNS = `g.id, g.user_id, g.title, g.emoji, g.color, g.description, g.views, g.likes,
  g.created_at, g.updated_at, jsonb_array_length(g.blocks) > 0 AS has_blocks, u.username AS author`;

const setSessionCookie = (res, token) => {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'lax',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: '/'
  });
};

const createSession = async (res, userId) => {
  const token = crypto.randomBytes(32).toString('base64url');
  await query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3::int))`,
    [sha256(token), userId, SESSION_DAYS]
  );
  setSessionCookie(res, token);
};

const likedIdsFor = async (userId) => {
  const r = await query('SELECT game_id FROM game_likes WHERE user_id = $1', [userId]);
  return r.rows.map((x) => x.game_id);
};

// Descobre quem está logado (se alguém estiver)
const loadUser = async (req, res, next) => {
  req.user = null;
  const token = req.cookies?.[SESSION_COOKIE];
  if (token && typeof token === 'string' && token.length < 200) {
    const r = await query(
      `SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [sha256(token)]
    );
    if (r.rows[0]) req.user = r.rows[0];
  }
  next();
};
app.use('/api', loadUser);

const requireUser = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Entre na sua conta para continuar.' });
  next();
};

// Valida e limpa os dados de um jogo enviados pelo site
const readGameBody = (body) => {
  const b = body || {};
  const title = cutChars(String(b.title ?? '').trim(), 50) || 'Jogo Sem Nome';
  const emoji = cutChars(String(b.emoji ?? '').trim(), 8) || '🎮';
  const color = HEX_COLOR_RE.test(String(b.color ?? '')) ? String(b.color) : '#4C5BFF';
  const description = cutChars(String(b.description ?? '').trim(), 110);
  const code = String(b.code ?? '');
  if (!code.trim()) return { error: 'O código do jogo está vazio.' };
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    return { error: 'Código muito grande! O limite é ' + Math.floor(MAX_CODE_BYTES / 1024) + ' KB.' };
  }
  const blocks = Array.isArray(b.blocks) ? b.blocks.slice(0, MAX_BLOCKS) : [];
  return { title, emoji, color, description, code, blocks: JSON.stringify(blocks) };
};

// ---------------------------------------------------------------- contas
app.get('/api/auth/me', async (req, res) => {
  if (!req.user) return res.json({ user: null, likedIds: [] });
  res.json({ user: publicUser(req.user), likedIds: await likedIdsFor(req.user.id) });
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ error: 'Nome de usuário inválido: use de 3 a 20 letras, números, _ . ou -.' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'A senha precisa ter pelo menos 6 caracteres.' });
  if (Buffer.byteLength(password, 'utf8') > 72) return res.status(400).json({ error: 'Senha longa demais (máximo 72 caracteres).' });

  const hash = await bcrypt.hash(password, 10);
  const r = await query(
    `INSERT INTO users (username, username_lower, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (username_lower) DO NOTHING RETURNING id, username`,
    [username, username.toLowerCase(), hash]
  );
  if (!r.rows[0]) return res.status(409).json({ error: 'Esse nome de usuário já existe. Escolha outro.' });

  await createSession(res, r.rows[0].id);
  res.status(201).json({ user: publicUser(r.rows[0]), likedIds: [] });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  const r = await query('SELECT id, username, password_hash FROM users WHERE username_lower = $1', [username.toLowerCase()]);
  const row = r.rows[0];
  const ok = row ? await bcrypt.compare(password, row.password_hash) : false;
  if (!ok) return res.status(401).json({ error: 'Usuário ou senha incorretos.' });

  await createSession(res, row.id);
  res.json({ user: publicUser(row), likedIds: await likedIdsFor(row.id) });
});

app.post('/api/auth/logout', async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [sha256(String(token))]);
  res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, secure: IS_PROD, sameSite: 'lax' });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- jogos
app.get('/api/games', async (req, res) => {
  const r = await query(
    `SELECT ${GAME_COLUMNS} FROM games g JOIN users u ON u.id = g.user_id
     ORDER BY g.views DESC, g.likes DESC, g.created_at DESC LIMIT 500`
  );
  res.json({ games: r.rows.map((row) => gameFromRow(row, false)) });
});

app.get('/api/games/:id', async (req, res) => {
  const r = await query(
    `SELECT ${GAME_COLUMNS}, g.code, g.blocks FROM games g JOIN users u ON u.id = g.user_id WHERE g.id = $1`,
    [req.params.id]
  );
  if (!r.rows[0]) return res.status(404).json({ error: 'Jogo não encontrado.' });
  res.json({ game: gameFromRow(r.rows[0], true) });
});

const selectFullGame = async (id) => {
  const r = await query(
    `SELECT ${GAME_COLUMNS}, g.code, g.blocks FROM games g JOIN users u ON u.id = g.user_id WHERE g.id = $1`,
    [id]
  );
  return r.rows[0] ? gameFromRow(r.rows[0], true) : null;
};

app.post('/api/games', requireUser, async (req, res) => {
  const g = readGameBody(req.body);
  if (g.error) return res.status(400).json({ error: g.error });
  const id = crypto.randomUUID();
  await query(
    `INSERT INTO games (id, user_id, title, emoji, color, description, code, blocks)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [id, req.user.id, g.title, g.emoji, g.color, g.description, g.code, g.blocks]
  );
  res.status(201).json({ game: await selectFullGame(id) });
});

app.put('/api/games/:id', requireUser, async (req, res) => {
  const g = readGameBody(req.body);
  if (g.error) return res.status(400).json({ error: g.error });
  const r = await query(
    `UPDATE games SET title = $3, emoji = $4, color = $5, description = $6, code = $7, blocks = $8::jsonb, updated_at = now()
     WHERE id = $1 AND user_id = $2`,
    [req.params.id, req.user.id, g.title, g.emoji, g.color, g.description, g.code, g.blocks]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: 'Jogo não encontrado ou não é seu.' });
  res.json({ game: await selectFullGame(req.params.id) });
});

app.delete('/api/games/:id', requireUser, async (req, res) => {
  const r = await query('DELETE FROM games WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (r.rowCount === 0) return res.status(404).json({ error: 'Jogo não encontrado ou não é seu.' });
  res.json({ ok: true });
});

app.post('/api/games/:id/view', async (req, res) => {
  await query('UPDATE games SET views = views + 1 WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

app.post('/api/games/:id/like', requireUser, async (req, res) => {
  const gameId = req.params.id;
  const wantLiked = req.body?.liked !== false;
  const exists = await query('SELECT 1 FROM games WHERE id = $1', [gameId]);
  if (!exists.rows[0]) return res.status(404).json({ error: 'Jogo não encontrado.' });

  if (wantLiked) {
    const r = await query(
      'INSERT INTO game_likes (user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, gameId]
    );
    if (r.rowCount > 0) await query('UPDATE games SET likes = likes + 1 WHERE id = $1', [gameId]);
  } else {
    const r = await query('DELETE FROM game_likes WHERE user_id = $1 AND game_id = $2', [req.user.id, gameId]);
    if (r.rowCount > 0) await query('UPDATE games SET likes = GREATEST(likes - 1, 0) WHERE id = $1', [gameId]);
  }
  const g = await query('SELECT likes FROM games WHERE id = $1', [gameId]);
  res.json({ liked: wantLiked, likes: Number(g.rows[0]?.likes) || 0 });
});

// ---------------------------------------------------------------- site
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use(express.static(path.join(here, 'public'), { extensions: ['html'], maxAge: IS_PROD ? '1h' : 0 }));

// Erros inesperados viram uma resposta JSON amigável
app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Jogo grande demais para enviar.' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
  console.error('[erro]', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Erro no servidor. Tente de novo em instantes.' });
});

// Limpa sessões vencidas de hora em hora
const cleanSessions = () => query('DELETE FROM sessions WHERE expires_at < now()').catch(() => {});

initDb()
  .then(() => {
    cleanSessions();
    setInterval(cleanSessions, 60 * 60 * 1000).unref();
    app.listen(PORT, () => console.log('TACOBLOX rodando em http://localhost:' + PORT));
  })
  .catch((err) => {
    console.error('Não foi possível iniciar:', err.message);
    process.exit(1);
  });
