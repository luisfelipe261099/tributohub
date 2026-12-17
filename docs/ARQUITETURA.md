# Arquitetura

```
src/
  middleware.ts                  # sessão Supabase + proteção de rotas (públicas: /login /signup /portal)
  app/
    (auth)/login, signup         # cadastro cria escritório via trigger handle_new_user
    (app)/                       # área logada (sidebar + topbar + modal de upload)
      dashboard/                 # KPIs + carteira ordenada por urgência + busca
      clients/new/               # cadastro com validação de CNPJ
      clients/[id]/              # 3 abas: Diagnóstico & De-Para · Radar B2B · Portal do Cliente
      radar/                     # clientes do Simples ordenados por % B2B
      settings/                  # white-label: nome, logo (Storage), cor, WhatsApp, limite B2B
    report/[id]/                 # relatório A4 de 1 página (HTML → "Salvar como PDF")
    portal/[token]/              # Portal Semáforo público (RPC security definer portal_get)
    portal/[token]/csv/          # CSV do portal (respeita portal_settings)
    api/upload/                  # recebe .zip/.xml/.csv → motor → audit_items → resumo do cliente
    api/clients/[id]/csv/        # CSV De-Para do escritório
  lib/
    fiscal/                      # motor puro, sem dependência de banco (testável)
      xml/parse.ts               # NF-e/NFC-e/NFS-e → ParsedDocument
      audit/validate.ts          # regras (tax_rules) + verificações (audit_checks)
      audit/score.ts             # score, semáforo, radar B2B
      ingest/unzip.ts, catalog.ts
      output/outputs.ts          # CSV De-Para + mensagem WhatsApp
      engine.ts                  # orquestra: XMLs → linhas de audit_items
    audit-service.ts             # grava lote/itens no Supabase e recalcula o cliente
    session.ts, supabase/        # clientes Supabase SSR + contexto do escritório
  components/                    # UI (badges, botões, modal, toast, shell)
supabase/schema.sql              # script único: tabelas, RLS, funções, view, storage, seed
scripts/                         # gerador do .zip de demonstração + testes do motor
dev/                             # Postgres local + gateway que imita o Supabase + teste e2e
```

## Decisões

- **Multi-tenant por RLS**: toda tabela tem `office_id` e policy `office_id = current_office_id()`. O app usa só a anon key + sessão do usuário; não há service role no servidor.
- **Portal sem login**: token de 48 hex (192 bits) + RPC `security definer` que devolve só o necessário e respeita os toggles. "Gerar novo link" invalida o anterior.
- **Regras no banco**: `tax_rules` (NCM/NBS → cClassTrib, globais ou por escritório) e `audit_checks` (severidade + texto técnico + texto simples).
- **Produtos agrupados**: a view `client_product_findings` agrupa os itens das notas por produto. É a base da tabela de diagnóstico, do CSV e do portal.
- **PDF**: HTML com CSS de impressão (A4). O navegador gera o PDF sem depender de Puppeteer/Chromium no servidor.

## Arquivos

  dev/e2e.py
  dev/local-db.sh
  dev/reset.sql
  dev/supabase-gateway.mjs
  dev/supabase-stub.sql
  public/demo/padaria-central-demo.zip
  scripts/make-demo.ts
  scripts/test-engine.ts
  src/app/(app)/clients/[id]/client-view.tsx
  src/app/(app)/clients/[id]/page.tsx
  src/app/(app)/clients/actions.ts
  src/app/(app)/clients/new/form.tsx
  src/app/(app)/clients/new/page.tsx
  src/app/(app)/dashboard/clients-table.tsx
  src/app/(app)/dashboard/page.tsx
  src/app/(app)/layout.tsx
  src/app/(app)/radar/page.tsx
  src/app/(app)/settings/actions.ts
  src/app/(app)/settings/page.tsx
  src/app/(app)/settings/settings-form.tsx
  src/app/(auth)/actions.ts
  src/app/(auth)/auth-form.tsx
  src/app/(auth)/login/page.tsx
  src/app/(auth)/signup/page.tsx
  src/app/api/clients/[id]/csv/route.ts
  src/app/api/upload/route.ts
  src/app/globals.css
  src/app/layout.tsx
  src/app/not-found.tsx
  src/app/page.tsx
  src/app/portal/[token]/csv/route.ts
  src/app/portal/[token]/page.tsx
  src/app/report/[id]/page.tsx
  src/app/report/[id]/print-button.tsx
  src/components/app/shell.tsx
  src/components/app/upload-modal.tsx
  src/components/office-mark.tsx
  src/components/ui/badges.tsx
  src/components/ui/button.tsx
  src/components/ui/modal.tsx
  src/components/ui/toast.tsx
  src/lib/audit-service.ts
  src/lib/cn.ts
  src/lib/fiscal/audit/score.ts
  src/lib/fiscal/audit/validate.ts
  src/lib/fiscal/engine.ts
  src/lib/fiscal/ingest/catalog.ts
  src/lib/fiscal/ingest/unzip.ts
  src/lib/fiscal/output/outputs.ts
  src/lib/fiscal/types.ts
  src/lib/fiscal/xml/parse.ts
  src/lib/format.ts
  src/lib/session.ts
  src/lib/supabase/client.ts
  src/lib/supabase/server.ts
  src/middleware.ts
  supabase/schema.sql
