# TributoHub — Hub de Transição Tributária

SaaS B2B2C para escritórios de contabilidade: audita XMLs de NF-e/NFC-e/NFS-e para a Reforma Tributária (IBS/CBS/cClassTrib), gera **CSV De-Para** + **mensagem de WhatsApp**, detecta **oportunidades de Simples Híbrido** (Radar B2B) e publica um **Portal Semáforo** white-label por link mágico.

Stack: Next.js 15 (App Router, TypeScript) · Tailwind CSS v4 · Lucide · Supabase (Postgres + Auth + Storage, RLS por `office_id`) · `fast-xml-parser` · `fflate`.

---

## Rodar em produção (Supabase + Vercel) — ~10 minutos

1. **Crie um projeto no Supabase** (supabase.com → New project).
2. **Banco:** abra *SQL Editor*, cole todo o `supabase/schema.sql` e clique *Run*. Ele cria tabelas, RLS, funções, view, bucket `office-logos` e o seed de `tax_rules`/`audit_checks`. Pode rodar de novo sem quebrar (idempotente).
3. **Auth:** *Authentication → Sign In / Providers → Email*. Para testar rápido, desligue **Confirm email**. Em produção deixe ligado e configure em *URL Configuration* o `Site URL` com a URL do app.
4. **Variáveis:** copie `.env.example` para `.env.local` e preencha com *Project Settings → API* (`URL` e `anon public key`).
5. **Local:** `npm install` → `npm run dev` → http://localhost:3000/signup
6. **Deploy:** suba no GitHub e importe na Vercel com as mesmas variáveis (troque `NEXT_PUBLIC_APP_URL` para o domínio final — é ele que vai no Link Mágico).

Teste rápido: cadastre o escritório → cadastre o cliente **CNPJ 12.345.678/0001-95 (Simples Nacional)** → *Novo Upload* → clique em “Baixar .zip de demonstração” e envie esse arquivo.

> `plan_status` (trial/active/past_due/canceled) é alterado manualmente na tabela `offices` pelo painel do Supabase. `canceled` bloqueia novos uploads.

## Rodar 100% local sem Supabase (opcional, para desenvolvimento)

Requer Postgres 16 instalado. O gateway em `dev/` imita as APIs do Supabase (Auth, REST e Storage) sobre o Postgres local, aplicando o RLS de verdade.

```bash
npm run local:db                 # Postgres :54322 + stubs + schema
npm run local:gateway            # imprime a ANON_KEY → cole no .env.local
# .env.local: NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
npm run dev
```

## Testes

```bash
npm test             # motor: parser NF-e/NFS-e, regras, score, CSV, WhatsApp
npm run typecheck
python3 dev/e2e.py   # ponta a ponta no navegador (Playwright), com o app rodando
```

## Como funciona o motor

1. `ingest/unzip.ts` extrai XMLs do .zip (limites contra zip bomb, ISO-8859-1/UTF-8).
2. `xml/parse.ts` lê NF-e/NFC-e (layout 4.00 + grupo `IBSCBS` da NT 2025.002-RTC) e NFS-e Nacional (`infDPS/IBSCBS`). Eventos e cancelamentos são ignorados.
3. `audit/validate.ts` cruza cada item com `tax_rules` (maior prefixo de NCM/NBS vence; regra do escritório vence a global) e com `audit_checks` (severidade e textos ficam **no banco**, nada hardcoded).
4. `audit/score.ts` calcula score 0–100 (crítico pesa 1, atenção pesa 0,35), semáforo e % B2B. Faixas: Verde ≥ 85 e sem críticos · Amarelo ≥ 70 · Vermelho < 70 ou ≥ 10% dos itens críticos.
5. Reenviar os mesmos XMLs não duplica nada (upsert por `client_id + chave + item`).

Verificações: `NCM_INVALID`, `NCM_GENERIC`, `IBSCBS_MISSING`, `CCLASSTRIB_MISSING`, `CST_MISMATCH`, `CCLASSTRIB_MISMATCH`, `BENEFIT_UNVERIFIED`, `NCM_CATALOG_DIVERGENT` (quando a planilha .csv de produtos com colunas `codigo;descricao;ncm` é enviada junto).

Para mudar uma severidade ou um texto do WhatsApp/Portal: `update audit_checks set ...`. Para regras próprias do escritório: `insert into tax_rules (office_id, ncm_prefix, expected_cclasstrib, rate_type, description) ...`.

## ⚠️ Antes de vender

- O seed de `tax_rules` traz **exemplos**. Valide e complete com a tabela cClassTrib vigente (Informe Técnico 2025.002 no Portal da NF-e) e com os anexos da LC 214/2025.
- A obrigatoriedade do grupo `IBSCBS` na NF-e foi adiada (regra UB12-10). Por isso `IBSCBS_MISSING` está como **Atenção**. Mude para crítico quando a regra entrar em produção.
- O texto do Radar não cita datas de janela de opção do Simples Híbrido. Confirme as datas oficiais antes de colocá-las no PDF.
- Upload direto via API Route: na Vercel o corpo máximo por request é 4,5 MB. Para lotes maiores, divida o .zip ou evolua para upload direto no Supabase Storage + processamento em background (próxima fase).

Arquitetura e pastas: `docs/ARQUITETURA.md`.
