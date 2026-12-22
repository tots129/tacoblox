# 🌮 TACOBLOX

Plataforma estilo Scratch para criar, testar e guardar jogos em HTML. É um **site estático**: não tem servidor nem banco de dados, então fica **grátis** no Render (sites estáticos não gastam as horas do plano gratuito).

```
tacoblox/
├── public/index.html   ← o site inteiro
├── render.yaml         ← configuração pronta para o Render
└── README.md
```

## Como funciona

- Cada pessoa monta o jogo e, ao apertar **ACABEI**, precisa escrever **quem fez o jogo** (um apelido).
- O jogo fica salvo **no navegador daquele aparelho**: a vitrine CRIAÇÕES mostra os jogos feitos ali.
- Para mostrar um jogo a outra pessoa: abra o jogo e clique em **⬇️ .html**. O arquivo baixado abre em qualquer navegador.
- Se a pessoa limpar os dados do navegador, os jogos daquele aparelho somem. Baixar o `.html` serve como cópia de segurança.

## Publicar no Render

1. Entre em **https://dashboard.render.com** com a conta do GitHub.
2. Clique em **+ New → Blueprint** e escolha o repositório **tacoblox**. (Se a Blueprint `tacoblox` já existe, abra ela e clique em **Manual sync**.)
3. Clique em **Deploy Blueprint**. Em 1 ou 2 minutos aparece o endereço, por exemplo `https://tacoblox.onrender.com`.

**Sem Blueprint:** **+ New → Static Site** → repositório `tacoblox` → **Build Command:** `echo ok` → **Publish Directory:** `public` → **Deploy Static Site**.

## Atualizar o site

Edite e envie para o GitHub. O Render publica sozinho em cerca de 1 minuto.

```powershell
git add .
```
```powershell
git commit -m "Descreva o que mudou"
```
```powershell
git push
```

## Versão com contas (guardada no histórico)

A versão com contas de usuário e banco Neon (servidor Node.js) continua no histórico do Git, no commit `8e2cbdb`. Para recuperá-la numa pasta separada:

```powershell
git worktree add ..\tacoblox-com-contas 8e2cbdb
```
