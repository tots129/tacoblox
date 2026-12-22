# 🌮 TACOBLOX

Plataforma estilo Scratch para criar, testar e compartilhar jogos em HTML, agora **com contas de usuário** e banco de dados **Neon** (PostgreSQL).

```
tacoblox/
├── public/index.html   ← o site (front-end)
├── server.js           ← servidor: API de contas e jogos
├── db.js               ← conexão com o banco (Neon)
├── schema.sql          ← tabelas (criadas automaticamente)
├── package.json        ← dependências e comandos
├── package-lock.json   ← versões exatas das dependências (envie também)
├── .gitignore          ← impede que senhas e node_modules subam pro GitHub
└── .env.example        ← modelo de configuração local
```

---

## Passo a passo para publicar

A ordem é: **1. Neon** (banco) → **2. GitHub** (código) → **3. Render** (site no ar).
Os três têm plano gratuito.

> 💡 **Dica de região:** o Render não tem servidor no Brasil. Para o site ficar rápido, coloque **os dois nos EUA (leste)**: Neon em *AWS US East (N. Virginia)* e Render em *Virginia (US East)*.

### 1. Neon: criar o banco de dados

1. Acesse **https://neon.tech** e clique em **Sign up** (pode entrar com a conta do GitHub ou do Google).
2. Crie um projeto (**Create project**):
   - **Project name:** `tacoblox`
   - **Postgres version:** a padrão
   - **Region:** `AWS US East (N. Virginia)`
3. No painel do projeto, clique no botão **Connect**.
4. Copie a **connection string**. Ela é parecida com:
   ```
   postgresql://neondb_owner:SENHA@ep-algo-123456.us-east-1.aws.neon.tech/neondb?sslmode=require
   ```
5. Guarde esse texto num lugar seguro: ele é a **senha do seu banco**. Nunca coloque no GitHub.

Você **não precisa criar tabelas**: o servidor cria tudo sozinho na primeira vez que liga. (Se quiser ver ou criar na mão, cole o conteúdo de `schema.sql` no **SQL Editor** do Neon.)

### 2. GitHub: enviar o código

1. Crie uma conta em **https://github.com** (se ainda não tiver).
2. Clique em **+** (canto superior direito) → **New repository**.
   - **Repository name:** `tacoblox`
   - Pode ser **Public** ou **Private** (o Render funciona com os dois)
   - **Não** marque "Add a README" (o projeto já tem um)
   - Clique em **Create repository**

Agora envie os arquivos. Escolha **um** dos jeitos:

**Jeito A: pelo navegador (mais fácil)**

1. Na página do repositório recém-criado, clique em **uploading an existing file**.
2. Abra a pasta `tacoblox` no Explorador de Arquivos e **arraste todo o conteúdo** dela (inclusive a pasta `public`) para a página.
   - Não envie a pasta `node_modules` nem um arquivo `.env`, se existirem.
   - O arquivo `.gitignore` começa com ponto e pode ficar oculto no Windows. Ative em *Exibir → Mostrar → Itens ocultos* para conseguir arrastá-lo também.
3. Clique em **Commit changes**.
4. Confira se aparece `public/index.html` na lista. Se o `index.html` ficou solto fora da pasta `public`, o site não vai abrir.

**Jeito B: pelo terminal (Git)**

Abra o PowerShell dentro da pasta `tacoblox` e rode, um de cada vez (troque `SEU-USUARIO` pelo seu usuário do GitHub):

```powershell
git init
```
```powershell
git add .
```
```powershell
git commit -m "Primeira versão do TACOBLOX"
```
```powershell
git branch -M main
```
```powershell
git remote add origin https://github.com/SEU-USUARIO/tacoblox.git
```
```powershell
git push -u origin main
```

Se o Git pedir nome e e-mail antes do commit, configure com `git config --global user.name "Seu Nome"` e `git config --global user.email "seu@email"`.

### 3. Render: colocar o site no ar

1. Acesse **https://render.com** e clique em **Get Started**. Entre **com a conta do GitHub** (isso já conecta os dois).
2. No painel, clique em **+ New** → **Web Service**.
3. Escolha o repositório `tacoblox` (se ele não aparecer, clique em *Configure account* e dê acesso ao repositório).
4. Preencha:

   | Campo | Valor |
   |---|---|
   | **Name** | `tacoblox` (vira o endereço `tacoblox.onrender.com`, se estiver livre) |
   | **Language / Runtime** | `Node` |
   | **Branch** | `main` |
   | **Region** | `Virginia (US East)` |
   | **Build Command** | `npm install` |
   | **Start Command** | `npm start` |
   | **Instance Type** | `Free` |

5. Desça até **Environment Variables** e adicione duas:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | a connection string que você copiou do Neon |
   | `NODE_ENV` | `production` |

6. (Opcional) Em **Advanced → Health Check Path**, coloque `/healthz`.
7. Clique em **Deploy Web Service** e espere aparecer **Live** (leva uns 2 a 5 minutos). No log deve aparecer:
   ```
   [db] conectado (neon) e tabelas prontas.
   TACOBLOX rodando em http://localhost:10000
   ```
8. Abra o endereço que aparece no topo (ex.: `https://tacoblox.onrender.com`). O selo no cabeçalho deve mostrar **Online**. Clique em **👤 Entrar → Criar conta** e publique seu primeiro jogo! 🎉

### Atualizar o site depois

Toda vez que você mudar algo e enviar ao GitHub, o Render publica sozinho em 2 a 3 minutos.

- **Pelo navegador:** abra o arquivo no GitHub → ícone de lápis → edite → **Commit changes**.
- **Pelo terminal:**
  ```powershell
  git add .
  ```
  ```powershell
  git commit -m "Descreva o que mudou"
  ```
  ```powershell
  git push
  ```

---

## Testar no seu computador (opcional)

Precisa do **Node.js 20 ou mais novo** (baixe a versão LTS em https://nodejs.org). Na pasta `tacoblox`:

```powershell
npm install
```
```powershell
npm run dev
```

Abra **http://localhost:3000**. Sem configurar nada, ele usa um **banco de teste em memória** (os dados somem quando você fecha o servidor).

Para testar usando o banco do Neon: copie `.env.example` para `.env`, cole sua connection string nele e rode `npm run neon`.

Se você abrir o `index.html` direto (dois cliques), o site funciona em **Modo local**: sem contas, salvando só naquele navegador.

---

## Problemas comuns

| Sintoma | Solução |
|---|---|
| Site demora ~1 minuto para abrir | Normal no plano grátis do Render: o servidor "dorme" após 15 min sem visitas e acorda no primeiro acesso. |
| Log do Render: `DATABASE_URL não foi definida` | Faltou a variável no passo 3.5. Vá em *Environment*, adicione e clique em *Save, rebuild and deploy*. |
| Log: `password authentication failed` ou `ENOTFOUND` | A connection string foi copiada errada. Copie de novo no botão **Connect** do Neon. |
| Selo mostra **Offline (modo local)** | O servidor caiu ou está acordando. Clique em **🔄 Reconectar** depois de alguns segundos. |
| Página 404 / "Cannot GET /" | O `index.html` precisa estar dentro da pasta `public/` no GitHub. |

---

## Como funcionam as contas (resumo técnico)

- Senhas são guardadas com **bcrypt** (nunca em texto puro).
- O login cria uma sessão guardada num **cookie HttpOnly** (o JavaScript dos jogos não consegue ler).
- Os jogos da comunidade rodam num `iframe` isolado (`sandbox` sem `allow-same-origin`), então um jogo não consegue mexer na conta de quem está jogando.
- Limite de tentativas de login (30 a cada 15 min por IP) contra quem tenta adivinhar senhas.
- Só o dono de um jogo pode editar ou excluir; curtir exige conta; cada conta curte um jogo uma vez.

### Rotas da API

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/auth/me` | Quem está logado |
| POST | `/api/auth/register` | Criar conta `{ username, password }` |
| POST | `/api/auth/login` | Entrar `{ username, password }` |
| POST | `/api/auth/logout` | Sair |
| GET | `/api/games` | Lista de jogos (sem o código) |
| GET | `/api/games/:id` | Jogo completo |
| POST | `/api/games` | Publicar (precisa de conta) |
| PUT | `/api/games/:id` | Editar (só o dono) |
| DELETE | `/api/games/:id` | Excluir (só o dono) |
| POST | `/api/games/:id/view` | Conta uma visualização |
| POST | `/api/games/:id/like` | Curtir/descurtir `{ liked: true/false }` |
