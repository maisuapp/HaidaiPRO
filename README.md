# HaidaiPRO

Aplicativo web progressivo (PWA) bilíngue (**PT | JP**) para gestão operacional de rodízio 4×2, registro de faltas, cobertura em tempo real, balanço de carga, passagem de turno (`夜勤 ↔ 昼勤`) e emissão de PDFs A4 com fonte **Noto Sans JP** offline.

> **Segurança e privacidade:** Este repositório contém somente o aplicativo e dados sintéticos de teste. Não versionar nomes reais, escalas reais, restrições individuais ou informações médicas. Os dados operacionais devem ficar no Supabase protegido por autenticação e Row Level Security (RLS), nunca em arquivos públicos do GitHub Pages.

## Stack

- React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- Supabase Auth, Postgres, RLS, Realtime e controle otimista de versão
- PWA com cache offline de leitura (IndexedDB/Dexie)
- Vitest, scanner de PII e build TypeScript/Vite

## Configuração do Supabase

O projeto HaidaiPRO usa a região Tokyo (`ap-northeast-1`). Para ativar a aplicação em produção:

1. No Supabase, abra o projeto **HaidaiPRO**.
2. Antes de executar `supabase/schema.sql`, substitua `SUBSTITUA-PELO-EMAIL-DA-EQUIPE` pelo e-mail definitivo da equipe.
3. Execute o SQL no SQL Editor. O helper de autorização fica no schema privado `private`, fora do schema exposto pela API.
4. Em Authentication → Providers → Email, desative o cadastro público.
5. Em Authentication → Users, crie manualmente a conta com o mesmo e-mail e uma senha forte.
6. No GitHub → Settings → Secrets and variables → Actions → Variables, configure:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (pode receber a publishable key `sb_publishable_...` ou a legacy anon key)
   - `VITE_TEAM_EMAIL`
7. Nunca configure nem exponha `service_role` no frontend, no Git ou nas variáveis `VITE_*`.

**Importante:** variáveis de build do GitHub Pages são públicas no bundle final. A URL e a publishable/anon key são identificadores públicos protegidos por RLS; não coloque segredos nelas.

## Publicação

- O workflow `.github/workflows/ci.yml` executa testes, scanner de PII e build em PRs e commits para `main`.
- O site atualmente publicado é servido por `gh-pages`: https://maisuapp.github.io/HaidaiPRO/
- A publicação automática de uma build ligada ao Supabase só deve ser habilitada depois de configurar as três variáveis acima e confirmar o login/sincronização. Não faça deploy de uma build sem configuração, pois ela apresentará somente a tela de configuração/demo.

## Primeiro carregamento de dados

Após autenticar:
1. Abra **Cadastros → Importar / Exportar**.
2. Opcionalmente carregue o arquivo local de regras operacionais.
3. Selecione a planilha oficial `.xlsx`, revise o resumo e as advertências da prévia e confirme a importação.
4. Verifique mês, ciclo, áreas, faltas e balanço antes de publicar.

As observações médicas devem ser excluídas ou convertidas em restrições operacionais mínimas, sem diagnóstico ou dado de saúde identificável.

## Comandos de desenvolvimento

```bash
npm ci
npm test
npm run scan:pii
npm run build
npm run test:local
```

`npm run test:local` pode depender dos arquivos locais em `dados/`; esses arquivos devem permanecer fora do Git.

## Regras operacionais registradas

- Base do ciclo 4×2: `2026-12-01`.
- Alvo da linha: 23 operadores/dia.
- Controle de concorrência: versão otimista nas tabelas de estado, meses e passagem de turno.
- Offline: último snapshot disponível para consulta; edições exigem conexão.
- PIN local é conveniência de tela, não substitui autenticação Supabase.
