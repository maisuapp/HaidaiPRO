# HaidaiPRO

Aplicativo web progressivo (PWA) bilíngue (**PT | JP**) para gestão operacional de rodízio 4×2, registro de faltas, cobertura em tempo real, balanço de carga, passagem de turno (`夜勤 ↔ 昼勤`) e emissão de PDFs A4 com fonte **Noto Sans JP** offline.

> **Segurança e privacidade:** Este repositório contém **somente o aplicativo**. Nenhum dado real, nome de operador, escala, restrição individual ou observação médica é versionado ou publicado no GitHub Pages. Todos os dados operacionais residem no **Supabase** atrás de autenticação obrigatória e Row Level Security (RLS).

## Stack

- React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- `lucide-react`, `recharts`, `qrcode`, `xlsx` (SheetJS), `dexie`, `jspdf`, `html2canvas`
- `vite-plugin-pwa` (offline, ícones 192 / 512 / maskable, `noindex, nofollow`)
- `@fontsource/noto-sans-jp` (offline para `休`, `配台`, `昼勤`, `夜勤`)
- `@supabase/supabase-js` (Auth, Postgres com bloqueio otimista por versão, Realtime, RLS)
- Vitest (testes públicos sintéticos no CI + `npm run test:local` ignorando `dados/` quando ausente)

## Configuração única do Supabase (obrigatória)

1. Crie um projeto gratuito no [Supabase](https://supabase.com/).
2. Abra o **SQL Editor**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql), troque `'equipe@haidaipro.local'` pelo e-mail escolhido para a conta única da equipe e execute.
3. Em **Authentication → Providers → Email**, **desative** o cadastro público (*Allow new users to sign up*).
4. Em **Authentication → Users**, crie manualmente a conta única da equipe com o mesmo e-mail e uma **senha forte**.
5. Em **Project Settings → API**, copie:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon` / `publishable` key → `VITE_SUPABASE_ANON_KEY` (nunca use `service_role`!)
6. Configure no GitHub (**Settings → Secrets and variables → Actions → Variables**):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_TEAM_EMAIL`
7. No GitHub (**Settings → Pages**), selecione **Source: GitHub Actions**.
8. Dispare novamente o workflow **Build, Test & Deploy to GitHub Pages**.

## Como usar localmente

```bash
npm install
npm test          # testes públicos (dados fictícios)
npm run test:local # testes locais (lê dados/ se existir; ignorado no CI)
npm run scan:pii  # varredura anti-vazamento (arquivos rastreados, histórico Git e dist/)
npm run build
```

## Primeira carga dos dados reais

Após fazer login com a senha da equipe:
1. Abra **Cadastros → Importar / Exportar**.
2. (Opcional) Carregue `dados/regras.local.json`.
3. Selecione a planilha `.xlsx` oficial, revise a prévia e confirme o envio para o Supabase.

Observações médicas são automaticamente substituídas por **"Restrição operacional"** durante a importação.

## Decisões de arquitetura documentadas

- **Base do ciclo 4×2:** `2026-12-01` (`m = ((diffDias % 6) + 6) % 6`; folga A em `{1,2}`, B em `{3,4}`, C em `{5,0}`).
- **Alvo da linha:** 23 operadores/dia (corrigindo o texto antigo "22 na linha" da aba Guia). Postos `A7`/`A7#` são contabilizados no Balanço (peso 4,5) fora dos 23 postos fixos da linha.
- **Controle de concorrência:** todas as tabelas principais possuem trigger `haidai_bump_version()` e checagem otimista de `version`. Se outro aparelho salvar antes, a gravação é recusada e o app recarrega a versão atual sem sobrescrever.
- **Offline:** o app armazena o último snapshot em Dexie/IndexedDB exclusivamente para leitura com data/hora visíveis; edições ficam bloqueadas sem conexão. O botão **Sair** limpa o cache local.
- **PDF & QR:** os três relatórios (mensal A4 paisagem, folha do dia A4 retrato com assinaturas e QR, e balanço) funcionam via download direto (`html2canvas` + `jsPDF`) e impressão nativa (`@media print`). O QR abre `#/hoje?date=YYYY-MM-DD` após o login.
- **PIN opcional:** atua apenas como trava rápida de tela no aparelho; a proteção real dos dados é a sessão autenticada no Supabase.
