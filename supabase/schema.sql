-- =====================================================================
-- TributoHub — Hub de Transição Tributária
-- Script completo para o SQL Editor do Supabase (rodar uma vez, inteiro).
-- Multi-tenant por office_id, RLS em todas as tabelas, Storage e seed.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Tipos
-- ---------------------------------------------------------------------
do $$ begin
  create type tax_regime as enum ('simples_nacional','lucro_presumido','lucro_real','mei');
exception when duplicate_object then null; end $$;

do $$ begin
  create type semaphore as enum ('verde','amarelo','vermelho','sem_dados');
exception when duplicate_object then null; end $$;

do $$ begin
  create type severity as enum ('ok','atencao','critico');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.offices (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null,
  logo_url               text,
  primary_color          text not null default '#4F46E5' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  whatsapp               text,
  plan_status            text not null default 'trial' check (plan_status in ('trial','active','past_due','canceled')),
  b2b_threshold_percent  numeric(5,2) not null default 40 check (b2b_threshold_percent between 0 and 100),
  created_at             timestamptz not null default now()
);

create table if not exists public.users (
  id          uuid primary key references auth.users(id) on delete cascade,
  office_id   uuid not null references public.offices(id) on delete cascade,
  email       text not null,
  name        text,
  role        text not null default 'owner' check (role in ('owner','admin','member')),
  created_at  timestamptz not null default now()
);
create index if not exists users_office_idx on public.users(office_id);

create table if not exists public.clients (
  id                   uuid primary key default gen_random_uuid(),
  office_id            uuid not null references public.offices(id) on delete cascade,
  cnpj                 text not null check (cnpj ~ '^[0-9]{14}$'),
  company_name         text not null,
  tax_regime           tax_regime not null,
  health_score         int check (health_score between 0 and 100),
  semaphore_status     semaphore not null default 'sem_dados',
  b2b_revenue_percent  numeric(5,2),
  total_revenue        numeric(15,2) not null default 0,
  open_issues          int not null default 0,  -- produtos distintos com pendência
  critical_issues      int not null default 0,  -- produtos distintos críticos
  b2b_opportunity      boolean not null default false,
  portal_token         text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  portal_settings      jsonb not null default '{"showCsvDownload": true, "showTechnicalCodes": false, "showValues": false}',
  last_audit_at        timestamptz,
  created_at           timestamptz not null default now(),
  unique (office_id, cnpj)
);
create index if not exists clients_office_idx on public.clients(office_id);

-- Regras de classificação: office_id NULL = regra global; preenchido = regra própria do escritório
create table if not exists public.tax_rules (
  id                   uuid primary key default gen_random_uuid(),
  office_id            uuid references public.offices(id) on delete cascade,
  code_type            text not null default 'NCM' check (code_type in ('NCM','NBS')),
  ncm_prefix           text not null default '' check (ncm_prefix ~ '^[0-9]*$'),
  expected_cclasstrib  text not null check (expected_cclasstrib ~ '^[0-9]{6}$'),
  rate_type            text not null check (rate_type in ('integral','aliquota_zero','reducao_60','reducao_30','isencao','monofasica')),
  description          text not null,
  legal_basis          text,
  also_selective_tax   boolean not null default false,
  active               boolean not null default true,
  created_at           timestamptz not null default now()
);
create index if not exists tax_rules_prefix_idx on public.tax_rules(code_type, ncm_prefix) where active;
create index if not exists tax_rules_office_idx on public.tax_rules(office_id);

-- Catálogo de verificações: severidade, peso no score e textos ficam no banco
create table if not exists public.audit_checks (
  code             text primary key,
  severity         severity not null,
  title            text not null,
  technical_msg    text not null,   -- para o contador. Placeholders: {ncm} {encontrado} {sugerido} {descricao}
  simple_msg       text not null,   -- para o empresário (WhatsApp / Portal), sem juridiquês
  active           boolean not null default true
);

create table if not exists public.audit_batches (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null references public.clients(id) on delete cascade,
  office_id       uuid not null references public.offices(id) on delete cascade,
  total_files     int not null default 0,
  parsed_files    int not null default 0,
  failed_files    int not null default 0,
  ignored_files   int not null default 0,
  total_items     int not null default 0,
  total_issues    int not null default 0,
  status          text not null default 'processing' check (status in ('processing','done','error')),
  error_message   text,
  file_errors     jsonb not null default '[]',
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  finished_at     timestamptz
);
create index if not exists audit_batches_client_idx on public.audit_batches(client_id, created_at desc);
create index if not exists audit_batches_office_idx on public.audit_batches(office_id);
create index if not exists audit_batches_created_by_idx on public.audit_batches(created_by);

create table if not exists public.audit_items (
  id                    uuid primary key default gen_random_uuid(),
  batch_id              uuid not null references public.audit_batches(id) on delete cascade,
  client_id             uuid not null references public.clients(id) on delete cascade,
  office_id             uuid not null references public.offices(id) on delete cascade,
  doc_type              text not null check (doc_type in ('NFE','NFCE','NFSE')),
  xml_key               text not null,
  item_number           int not null,
  issue_date            date,
  direction             text not null check (direction in ('saida','entrada','terceiros')),
  emitter_cnpj          text,
  recipient_doc         text,
  recipient_type        text not null check (recipient_type in ('PJ','PF','EXTERIOR','NAO_IDENTIFICADO')),
  is_b2b                boolean not null default false,
  is_revenue            boolean not null default false,
  cfop                  text,
  item_code             text,
  ncm                   text,
  nbs                   text,
  description           text,
  total_value           numeric(15,2) not null default 0,
  found_cst             text,
  found_cclasstrib      text,
  suggested_cclasstrib  text,
  rule_id               uuid references public.tax_rules(id) on delete set null,
  severity              severity not null,
  check_codes           text[] not null default '{}',
  issue_message         text,
  simple_message        text,
  fixed                 boolean not null default false,
  created_at            timestamptz not null default now(),
  unique (client_id, xml_key, item_number)
);
create index if not exists audit_items_client_idx on public.audit_items(client_id, severity);
create index if not exists audit_items_batch_idx on public.audit_items(batch_id);
create index if not exists audit_items_office_idx on public.audit_items(office_id);
create index if not exists audit_items_rule_idx on public.audit_items(rule_id);

-- ---------------------------------------------------------------------
-- 3. Funções auxiliares
-- ---------------------------------------------------------------------
create or replace function public.current_office_id()
returns uuid language sql stable security definer set search_path = public as $$
  select office_id from public.users where id = auth.uid()
$$;

-- Cria escritório + usuário quando alguém se cadastra no Supabase Auth.
-- O nome do escritório vem de raw_user_meta_data.office_name (enviado no signUp).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_office uuid;
begin
  insert into public.offices (name)
  values (coalesce(nullif(new.raw_user_meta_data->>'office_name',''), 'Meu Escritório'))
  returning id into v_office;

  insert into public.users (id, office_id, email, name, role)
  values (new.id, v_office, new.email, new.raw_user_meta_data->>'name', 'owner');
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Agregados de um cliente (base para score, semáforo e radar B2B)
drop function if exists public.client_item_stats(uuid);
create function public.client_item_stats(p_client_id uuid)
returns table (
  total_items     bigint,
  ok_items        bigint,
  warn_items      bigint,
  crit_items      bigint,
  revenue_total   numeric,
  revenue_b2b     numeric,
  open_products   bigint,   -- produtos distintos com pendência (o que o empresário precisa corrigir)
  crit_products   bigint
) language sql stable security invoker set search_path = public as $$
  select
    count(*),
    count(*) filter (where severity = 'ok' or fixed),
    count(*) filter (where severity = 'atencao' and not fixed),
    count(*) filter (where severity = 'critico' and not fixed),
    coalesce(sum(total_value) filter (where direction = 'saida' and is_revenue), 0),
    coalesce(sum(total_value) filter (where direction = 'saida' and is_revenue and is_b2b), 0),
    count(distinct (coalesce(item_code,''), coalesce(ncm, nbs, ''))) filter (where severity <> 'ok' and not fixed),
    count(distinct (coalesce(item_code,''), coalesce(ncm, nbs, ''))) filter (where severity = 'critico' and not fixed)
  from public.audit_items
  where client_id = p_client_id
$$;

-- ---------------------------------------------------------------------
-- 4. View de produtos (base da tabela de diagnóstico e do CSV De-Para)
-- ---------------------------------------------------------------------
create or replace view public.client_product_findings
with (security_invoker = true) as
select
  client_id,
  office_id,
  coalesce(nullif(item_code,''), '-')                         as item_code,
  coalesce(ncm, nbs, '')                                       as ncm,
  max(description)                                             as description,
  coalesce(found_cclasstrib, '')                               as found_cclasstrib,
  max(suggested_cclasstrib)                                    as suggested_cclasstrib,
  (array_agg(severity order by case severity when 'critico' then 3 when 'atencao' then 2 else 1 end desc))[1] as severity,
  (array_agg(issue_message  order by case severity when 'critico' then 3 when 'atencao' then 2 else 1 end desc))[1] as issue_message,
  (array_agg(simple_message order by case severity when 'critico' then 3 when 'atencao' then 2 else 1 end desc))[1] as simple_message,
  count(*)                                                     as occurrences,
  sum(total_value)                                             as total_value,
  bool_and(fixed)                                              as fixed
from public.audit_items
group by client_id, office_id, coalesce(nullif(item_code,''), '-'), coalesce(ncm, nbs, ''), coalesce(found_cclasstrib, '');

-- ---------------------------------------------------------------------
-- 5. Portal público (/portal/[token]) — sem login, via RPC security definer.
--    Devolve só o necessário e respeita portal_settings do cliente.
-- ---------------------------------------------------------------------
create or replace function public.portal_get(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c public.clients;
  o public.offices;
  s jsonb;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into c from public.clients where portal_token = p_token;
  if not found then return null; end if;
  select * into o from public.offices where id = c.office_id;
  s := c.portal_settings;

  return jsonb_build_object(
    'office', jsonb_build_object('name', o.name, 'logo_url', o.logo_url, 'primary_color', o.primary_color, 'whatsapp', o.whatsapp),
    'client', jsonb_build_object(
       'company_name', c.company_name, 'cnpj', c.cnpj, 'tax_regime', c.tax_regime,
       'health_score', c.health_score, 'semaphore_status', c.semaphore_status,
       'open_issues', c.open_issues, 'last_audit_at', c.last_audit_at),
    'settings', s,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
          'description', f.description,
          'severity', f.severity,
          'simple_message', f.simple_message,
          'ncm', case when (s->>'showTechnicalCodes')::boolean then f.ncm end,
          'found_cclasstrib', case when (s->>'showTechnicalCodes')::boolean then f.found_cclasstrib end,
          'suggested_cclasstrib', case when (s->>'showTechnicalCodes')::boolean then f.suggested_cclasstrib end,
          'total_value', case when (s->>'showValues')::boolean then f.total_value end
        ) order by case f.severity when 'critico' then 0 else 1 end, f.total_value desc)
      from (select * from public.client_product_findings
            where client_id = c.id and severity <> 'ok' and not fixed
            order by case severity when 'critico' then 0 else 1 end, total_value desc
            limit 50) f
    ), '[]'::jsonb)
  );
end $$;

-- CSV do portal (só quando o escritório permitir)
create or replace function public.portal_csv_rows(p_token text)
returns setof public.client_product_findings
language plpgsql stable security definer set search_path = public as $$
declare c public.clients;
begin
  select * into c from public.clients where portal_token = p_token and length(p_token) >= 32;
  if not found or not coalesce((c.portal_settings->>'showCsvDownload')::boolean, false) then return; end if;
  return query select * from public.client_product_findings
               where client_id = c.id and severity <> 'ok' and not fixed
               order by severity desc, total_value desc;
end $$;

revoke all on function public.portal_get(text) from public;
revoke all on function public.portal_csv_rows(text) from public;
grant execute on function public.portal_get(text) to anon, authenticated;
grant execute on function public.portal_csv_rows(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Row Level Security
-- ---------------------------------------------------------------------
alter table public.offices       enable row level security;
alter table public.users         enable row level security;
alter table public.clients       enable row level security;
alter table public.tax_rules     enable row level security;
alter table public.audit_checks  enable row level security;
alter table public.audit_batches enable row level security;
alter table public.audit_items   enable row level security;

drop policy if exists offices_select on public.offices;
drop policy if exists offices_update on public.offices;
create policy offices_select on public.offices for select to authenticated using (id = (select public.current_office_id()));
create policy offices_update on public.offices for update to authenticated
  using (id = (select public.current_office_id())) with check (id = (select public.current_office_id()));
-- plan_status só muda pelo painel do Supabase (service role), nunca pelo app
revoke update on public.offices from authenticated;
grant update (name, logo_url, primary_color, whatsapp, b2b_threshold_percent) on public.offices to authenticated;

drop policy if exists users_select on public.users;
create policy users_select on public.users for select to authenticated using (office_id = (select public.current_office_id()));

drop policy if exists clients_all on public.clients;
create policy clients_all on public.clients for all to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));

drop policy if exists tax_rules_select on public.tax_rules;
drop policy if exists tax_rules_write on public.tax_rules;
drop policy if exists tax_rules_insert on public.tax_rules;
drop policy if exists tax_rules_update on public.tax_rules;
drop policy if exists tax_rules_delete on public.tax_rules;
create policy tax_rules_select on public.tax_rules for select to authenticated
  using (office_id is null or office_id = (select public.current_office_id()));
create policy tax_rules_insert on public.tax_rules for insert to authenticated
  with check (office_id = (select public.current_office_id()));
create policy tax_rules_update on public.tax_rules for update to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));
create policy tax_rules_delete on public.tax_rules for delete to authenticated
  using (office_id = (select public.current_office_id()));

drop policy if exists audit_checks_select on public.audit_checks;
create policy audit_checks_select on public.audit_checks for select to authenticated using (true);

drop policy if exists audit_batches_all on public.audit_batches;
create policy audit_batches_all on public.audit_batches for all to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));

drop policy if exists audit_items_all on public.audit_items;
create policy audit_items_all on public.audit_items for all to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.clients, public.audit_batches, public.audit_items, public.tax_rules to authenticated;
grant select on public.offices, public.users, public.audit_checks, public.client_product_findings to authenticated;
grant execute on function public.client_item_stats(uuid), public.current_office_id() to authenticated;
revoke execute on function public.current_office_id() from public, anon;
revoke execute on function public.client_item_stats(uuid) from public, anon;

-- ---------------------------------------------------------------------
-- 7. Storage (logos públicos; pasta = office_id)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('office-logos', 'office-logos', true, 1048576, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;

drop policy if exists "logos_read_own_office" on storage.objects;
drop policy if exists "logos_write_own_office" on storage.objects;
drop policy if exists "logos_update_own_office" on storage.objects;
drop policy if exists "logos_delete_own_office" on storage.objects;
-- upsert de arquivo exige SELECT + INSERT + UPDATE
create policy "logos_read_own_office" on storage.objects for select to authenticated
  using (bucket_id = 'office-logos' and (storage.foldername(name))[1] = (select public.current_office_id())::text);
create policy "logos_write_own_office" on storage.objects for insert to authenticated
  with check (bucket_id = 'office-logos' and (storage.foldername(name))[1] = (select public.current_office_id())::text);
create policy "logos_update_own_office" on storage.objects for update to authenticated
  using (bucket_id = 'office-logos' and (storage.foldername(name))[1] = (select public.current_office_id())::text);
create policy "logos_delete_own_office" on storage.objects for delete to authenticated
  using (bucket_id = 'office-logos' and (storage.foldername(name))[1] = (select public.current_office_id())::text);

-- ---------------------------------------------------------------------
-- 8. Seed: catálogo de verificações
-- ---------------------------------------------------------------------
insert into public.audit_checks (code, severity, title, technical_msg, simple_msg) values
('OK', 'ok', 'Classificação consistente',
 'cClassTrib {encontrado} consistente com a regra para o código {ncm}.',
 'Tudo certo com este produto.'),
('NCM_INVALID', 'critico', 'NCM inválido ou ausente',
 'NCM "{ncm}" inválido (precisa ter 8 dígitos). Sem NCM correto não é possível definir o cClassTrib.',
 'O código fiscal (NCM) de "{descricao}" está errado no cadastro. Peça ao suporte do seu sistema para corrigir.'),
('NCM_GENERIC', 'atencao', 'NCM genérico',
 'NCM {ncm} genérico (00000000 ou terminado em 000000). Revisar a classificação fiscal do item.',
 'O código fiscal de "{descricao}" parece genérico. Vale confirmar com a contabilidade.'),
('IBSCBS_MISSING', 'atencao', 'Grupo IBS/CBS ausente',
 'Item sem grupo IBSCBS no XML. Sugestão de cClassTrib pela regra do NCM {ncm}: {sugerido}.',
 'Seu sistema de notas ainda não preenche os campos novos da Reforma Tributária para "{descricao}". Peça a atualização ao suporte do sistema.'),
('CCLASSTRIB_MISSING', 'critico', 'cClassTrib ausente',
 'Grupo IBSCBS presente, mas sem cClassTrib. Sugerido: {sugerido}.',
 'Falta o código da Reforma Tributária em "{descricao}". Sem ele a nota pode ser rejeitada.'),
('CST_MISMATCH', 'critico', 'CST incompatível com cClassTrib',
 'CST informado não corresponde aos 3 primeiros dígitos do cClassTrib {encontrado}.',
 'Os códigos de imposto de "{descricao}" estão se contradizendo. Precisa corrigir no cadastro.'),
('CCLASSTRIB_MISMATCH', 'critico', 'cClassTrib divergente da regra',
 'cClassTrib {encontrado} diverge do esperado {sugerido} para o NCM {ncm}.',
 '"{descricao}" está com o código de imposto errado. Com o ajuste, a empresa evita pagar imposto a mais ou ser autuada.'),
('NCM_CATALOG_DIVERGENT', 'atencao', 'NCM diferente do cadastro',
 'NCM da nota ({ncm}) diferente do NCM da planilha de produtos enviada.',
 'O código fiscal de "{descricao}" na nota é diferente do que está no seu cadastro de produtos.'),
('BENEFIT_UNVERIFIED', 'atencao', 'Benefício sem regra cadastrada',
 'cClassTrib {encontrado} indica benefício, mas não há regra específica para o NCM {ncm}. Confirmar enquadramento.',
 '"{descricao}" está marcado com um benefício de imposto que precisamos confirmar.')
on conflict (code) do update set
  severity = excluded.severity, title = excluded.title,
  technical_msg = excluded.technical_msg, simple_msg = excluded.simple_msg;

-- ---------------------------------------------------------------------
-- 9. Seed: tax_rules (exemplos globais — VALIDAR com a tabela cClassTrib
--    vigente do Portal da NF-e e com o texto da LC 214/2025 antes de produção)
-- ---------------------------------------------------------------------
delete from public.tax_rules where office_id is null;

insert into public.tax_rules (code_type, ncm_prefix, expected_cclasstrib, rate_type, description, legal_basis, also_selective_tax) values
-- Regra padrão: prefixo vazio casa com qualquer NCM (menor especificidade)
('NCM', '',         '000001', 'integral',      'Tributação integral IBS/CBS (regra padrão)', 'LC 214/2025', false),
-- Cesta Básica Nacional — Anexo I (alíquota zero)
('NCM', '100620',   '200003', 'aliquota_zero', 'Arroz descascado (cesta básica)',            'LC 214/2025, art. 125, Anexo I', false),
('NCM', '100630',   '200003', 'aliquota_zero', 'Arroz semibranqueado/branqueado (cesta básica)', 'LC 214/2025, art. 125, Anexo I', false),
('NCM', '10064000', '200003', 'aliquota_zero', 'Arroz quebrado (cesta básica)',              'LC 214/2025, art. 125, Anexo I', false),
('NCM', '0401',     '200003', 'aliquota_zero', 'Leite (cesta básica)',                       'LC 214/2025, art. 125, Anexo I', false),
('NCM', '04051000', '200003', 'aliquota_zero', 'Manteiga (cesta básica)',                    'LC 214/2025, art. 125, Anexo I', false),
('NCM', '071333',   '200003', 'aliquota_zero', 'Feijão comum (cesta básica)',                'LC 214/2025, art. 125, Anexo I', false),
('NCM', '09012',    '200003', 'aliquota_zero', 'Café torrado (cesta básica)',                'LC 214/2025, art. 125, Anexo I', false),
('NCM', '1101',     '200003', 'aliquota_zero', 'Farinha de trigo (cesta básica)',            'LC 214/2025, art. 125, Anexo I', false),
('NCM', '19021',    '200003', 'aliquota_zero', 'Massas alimentícias não cozidas (cesta básica)', 'LC 214/2025, art. 125, Anexo I', false),
('NCM', '19059090', '200003', 'aliquota_zero', 'Pão do tipo comum (cesta básica) — confirmar se o item é pão comum', 'LC 214/2025, art. 125, Anexo I', false),
('NCM', '0201',     '200003', 'aliquota_zero', 'Carnes bovinas frescas/refrigeradas (cesta básica)', 'LC 214/2025, art. 125, Anexo I', false),
('NCM', '0202',     '200003', 'aliquota_zero', 'Carnes bovinas congeladas (cesta básica)',   'LC 214/2025, art. 125, Anexo I', false),
-- Alimentos com redução de 60% — Anexo VII
('NCM', '0409',     '200034', 'reducao_60',    'Mel natural (redução de 60%)',               'LC 214/2025, Anexo VII', false),
-- Dispositivos médicos — Anexo IV (redução de 60%)
('NCM', '9018',     '200030', 'reducao_60',    'Instrumentos e aparelhos médicos (redução de 60%) — confirmar se consta no Anexo IV', 'LC 214/2025, art. 131, Anexo IV', false),
-- Produtos sujeitos também ao Imposto Seletivo (IBS/CBS integral + IS)
('NCM', '220210',   '000001', 'integral',      'Bebidas açucaradas — IBS/CBS integral + Imposto Seletivo', 'LC 214/2025, art. 409', true),
('NCM', '2402',     '000001', 'integral',      'Cigarros e charutos — IBS/CBS integral + Imposto Seletivo', 'LC 214/2025, art. 409', true),
-- Serviços (NFS-e por NBS) — regra padrão
('NBS', '',         '000001', 'integral',      'Serviços com tributação integral (regra padrão)', 'LC 214/2025', false);

-- ---------------------------------------------------------------------
-- 10. Perfil: cada pessoa edita o próprio nome
-- ---------------------------------------------------------------------

drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.users from authenticated;
grant update (name) on public.users to authenticated;

-- =====================================================================
-- 11. v2 — simulador, histórico, alertas, equipe, tarefas, leads, fornecedores
--     (idempotente: pode rodar de novo sobre um banco existente)
-- =====================================================================
alter table public.offices add column if not exists consulting_fee numeric(12,2) not null default 1500 check (consulting_fee >= 0);
alter table public.offices add column if not exists minutes_per_product int not null default 4 check (minutes_per_product between 0 and 240);
alter table public.offices add column if not exists rules_checked_at timestamptz not null default now();
revoke update on public.offices from authenticated;
grant update (name, logo_url, primary_color, whatsapp, b2b_threshold_percent, consulting_fee, minutes_per_product, rules_checked_at)
  on public.offices to authenticated;

alter table public.clients add column if not exists sim_settings jsonb not null default '{}';
alter table public.clients add column if not exists assigned_to uuid references public.users(id) on delete set null;
create index if not exists clients_assigned_idx on public.clients(assigned_to);

alter table public.audit_items add column if not exists emitter_crt text;
alter table public.audit_items add column if not exists emitter_name text;
create index if not exists audit_items_direction_idx on public.audit_items(client_id, direction);

-- Regras ganham updated_at: é assim que cada escritório descobre que precisa reauditar
alter table public.tax_rules add column if not exists updated_at timestamptz not null default now();
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists tax_rules_touch on public.tax_rules;
create trigger tax_rules_touch before update on public.tax_rules
  for each row execute function public.touch_updated_at();

-- Papel do usuário logado (owner/admin/member)
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.users where id = auth.uid()
$$;
revoke execute on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

-- Histórico de score (1 linha por cliente por dia)
create table if not exists public.score_snapshots (
  client_id            uuid not null references public.clients(id) on delete cascade,
  office_id            uuid not null references public.offices(id) on delete cascade,
  taken_on             date not null default current_date,
  health_score         int,
  semaphore_status     semaphore not null,
  open_issues          int not null default 0,
  critical_issues      int not null default 0,
  b2b_revenue_percent  numeric(5,2),
  primary key (client_id, taken_on)
);
create index if not exists score_snapshots_office_idx on public.score_snapshots(office_id);

-- Alertas para o escritório (mudança de regra, reauditoria, equipe)
create table if not exists public.alerts (
  id          uuid primary key default gen_random_uuid(),
  office_id   uuid not null references public.offices(id) on delete cascade,
  client_id   uuid references public.clients(id) on delete cascade,
  kind        text not null check (kind in ('rule_change','reaudit','team','info')),
  title       text not null,
  body        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists alerts_office_idx on public.alerts(office_id, created_at desc);
create index if not exists alerts_client_idx on public.alerts(client_id);

-- Tarefas por cliente
create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  office_id    uuid not null references public.offices(id) on delete cascade,
  client_id    uuid not null references public.clients(id) on delete cascade,
  title        text not null check (length(title) between 1 and 200),
  assigned_to  uuid references public.users(id) on delete set null,
  due_date     date,
  done         boolean not null default false,
  created_by   uuid references public.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists tasks_office_idx on public.tasks(office_id, done);
create index if not exists tasks_client_idx on public.tasks(client_id);
create index if not exists tasks_assigned_idx on public.tasks(assigned_to);
create index if not exists tasks_created_by_idx on public.tasks(created_by);

-- Convites de equipe
create table if not exists public.office_invites (
  id           uuid primary key default gen_random_uuid(),
  office_id    uuid not null references public.offices(id) on delete cascade,
  email        text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role         text not null default 'member' check (role in ('admin','member')),
  token        text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_by   uuid references public.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz
);
create index if not exists office_invites_office_idx on public.office_invites(office_id);
create index if not exists office_invites_created_by_idx on public.office_invites(created_by);

-- Leads do diagnóstico grátis (só entram pela função submit_lead; ninguém lê pelo app)
create table if not exists public.leads (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  name           text not null,
  office_name    text not null,
  email          text not null,
  whatsapp       text,
  clients_count  int,
  source         text not null default 'diagnostico',
  diagnostic     jsonb not null default '{}'
);
create index if not exists leads_email_idx on public.leads(lower(email), created_at desc);

alter table public.score_snapshots enable row level security;
alter table public.alerts          enable row level security;
alter table public.tasks           enable row level security;
alter table public.office_invites  enable row level security;
alter table public.leads           enable row level security;

drop policy if exists score_snapshots_all on public.score_snapshots;
create policy score_snapshots_all on public.score_snapshots for all to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));

drop policy if exists alerts_select on public.alerts;
drop policy if exists alerts_insert on public.alerts;
drop policy if exists alerts_update on public.alerts;
create policy alerts_select on public.alerts for select to authenticated using (office_id = (select public.current_office_id()));
create policy alerts_insert on public.alerts for insert to authenticated with check (office_id = (select public.current_office_id()));
create policy alerts_update on public.alerts for update to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));

drop policy if exists tasks_all on public.tasks;
create policy tasks_all on public.tasks for all to authenticated
  using (office_id = (select public.current_office_id())) with check (office_id = (select public.current_office_id()));

drop policy if exists invites_select on public.office_invites;
drop policy if exists invites_insert on public.office_invites;
drop policy if exists invites_delete on public.office_invites;
create policy invites_select on public.office_invites for select to authenticated
  using (office_id = (select public.current_office_id()) and (select public.current_user_role()) in ('owner','admin'));
create policy invites_insert on public.office_invites for insert to authenticated
  with check (office_id = (select public.current_office_id()) and (select public.current_user_role()) in ('owner','admin'));
create policy invites_delete on public.office_invites for delete to authenticated
  using (office_id = (select public.current_office_id()) and (select public.current_user_role()) in ('owner','admin'));

-- Remover alguém da equipe: owner/admin, nunca o dono nem a si mesmo
drop policy if exists users_delete_member on public.users;
create policy users_delete_member on public.users for delete to authenticated
  using (office_id = (select public.current_office_id())
         and (select public.current_user_role()) in ('owner','admin')
         and role <> 'owner' and id <> (select auth.uid()));

grant select, insert, update, delete on public.score_snapshots, public.tasks to authenticated;
grant select, insert, update on public.alerts to authenticated;
revoke update on public.alerts from authenticated;
grant update (read_at) on public.alerts to authenticated;
grant select, insert, delete on public.office_invites to authenticated;
grant delete on public.users to authenticated;

-- Regras globais e catálogo de verificações são públicos (usados no diagnóstico grátis)
drop policy if exists tax_rules_public on public.tax_rules;
create policy tax_rules_public on public.tax_rules for select to anon using (office_id is null and active);
drop policy if exists audit_checks_public on public.audit_checks;
create policy audit_checks_public on public.audit_checks for select to anon using (active);
grant select on public.tax_rules, public.audit_checks to anon;

-- Captura de lead (anônimo). Valida e limita repetição do mesmo e-mail.
create or replace function public.submit_lead(
  p_name text, p_office_name text, p_email text, p_whatsapp text, p_clients_count int, p_diagnostic jsonb, p_source text default 'diagnostico'
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(length(trim(p_name)),0) not between 2 and 120 then raise exception 'Informe seu nome'; end if;
  if coalesce(length(trim(p_office_name)),0) not between 2 and 160 then raise exception 'Informe o nome do escritório'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 200 then raise exception 'E-mail inválido'; end if;
  if p_whatsapp is not null and length(p_whatsapp) > 30 then raise exception 'WhatsApp inválido'; end if;
  if pg_column_size(p_diagnostic) > 20000 then raise exception 'Diagnóstico grande demais'; end if;
  select id into v_id from public.leads
   where lower(email) = lower(trim(p_email)) and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if found then return v_id; end if;
  insert into public.leads (name, office_name, email, whatsapp, clients_count, diagnostic, source)
  values (trim(p_name), trim(p_office_name), lower(trim(p_email)), nullif(regexp_replace(coalesce(p_whatsapp,''), '\D', '', 'g'), ''),
          case when p_clients_count between 0 and 100000 then p_clients_count end,
          coalesce(p_diagnostic, '{}'), left(coalesce(p_source,'diagnostico'), 40))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.submit_lead(text,text,text,text,int,jsonb,text) from public;
grant execute on function public.submit_lead(text,text,text,text,int,jsonb,text) to anon, authenticated;

-- Informações públicas de um convite (para a tela de cadastro)
create or replace function public.invite_info(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('office_name', o.name, 'email', i.email, 'role', i.role)
  from public.office_invites i join public.offices o on o.id = i.office_id
  where i.token = p_token and length(p_token) >= 32 and i.accepted_at is null and i.expires_at > now()
$$;
revoke all on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;

-- Cadastro: com convite válido entra no escritório existente; senão cria escritório novo
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_office uuid;
  v_inv public.office_invites;
  v_token text := nullif(new.raw_user_meta_data->>'invite_token','');
begin
  if v_token is not null then
    select * into v_inv from public.office_invites
     where token = v_token and accepted_at is null and expires_at > now() and lower(email) = lower(new.email)
     for update;
  end if;

  if v_inv.id is not null then
    insert into public.users (id, office_id, email, name, role)
    values (new.id, v_inv.office_id, new.email, new.raw_user_meta_data->>'name', v_inv.role);
    update public.office_invites set accepted_at = now() where id = v_inv.id;
    insert into public.alerts (office_id, kind, title, body)
    values (v_inv.office_id, 'team', 'Nova pessoa na equipe',
            coalesce(new.raw_user_meta_data->>'name', new.email) || ' aceitou o convite e já tem acesso.');
    return new;
  end if;

  insert into public.offices (name)
  values (coalesce(nullif(new.raw_user_meta_data->>'office_name',''), 'Meu Escritório'))
  returning id into v_office;
  insert into public.users (id, office_id, email, name, role)
  values (new.id, v_office, new.email, new.raw_user_meta_data->>'name', 'owner');
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Portal: inclui a evolução do score (últimos 12 registros)
create or replace function public.portal_get(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c public.clients;
  o public.offices;
  s jsonb;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into c from public.clients where portal_token = p_token;
  if not found then return null; end if;
  select * into o from public.offices where id = c.office_id;
  s := c.portal_settings;

  return jsonb_build_object(
    'office', jsonb_build_object('name', o.name, 'logo_url', o.logo_url, 'primary_color', o.primary_color, 'whatsapp', o.whatsapp),
    'client', jsonb_build_object(
       'company_name', c.company_name, 'cnpj', c.cnpj, 'tax_regime', c.tax_regime,
       'health_score', c.health_score, 'semaphore_status', c.semaphore_status,
       'open_issues', c.open_issues, 'last_audit_at', c.last_audit_at),
    'settings', s,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('date', h.taken_on, 'score', h.health_score, 'open', h.open_issues) order by h.taken_on)
      from (select * from public.score_snapshots where client_id = c.id order by taken_on desc limit 12) h
    ), '[]'::jsonb),
    'fixed_count', (select count(*) from public.client_product_findings f where f.client_id = c.id and f.fixed and f.severity <> 'ok'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
          'description', f.description,
          'severity', f.severity,
          'simple_message', f.simple_message,
          'ncm', case when (s->>'showTechnicalCodes')::boolean then f.ncm end,
          'found_cclasstrib', case when (s->>'showTechnicalCodes')::boolean then f.found_cclasstrib end,
          'suggested_cclasstrib', case when (s->>'showTechnicalCodes')::boolean then f.suggested_cclasstrib end,
          'total_value', case when (s->>'showValues')::boolean then f.total_value end
        ) order by case f.severity when 'critico' then 0 else 1 end, f.total_value desc)
      from (select * from public.client_product_findings
            where client_id = c.id and severity <> 'ok' and not fixed
            order by case severity when 'critico' then 0 else 1 end, total_value desc
            limit 50) f
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.portal_get(text) from public;
grant execute on function public.portal_get(text) to anon, authenticated;

-- Base do simulador: faturamento, B2B, compras, período e mix por tipo de alíquota
create or replace function public.client_sim_base(p_client_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'revenue',     coalesce(sum(i.total_value) filter (where i.direction = 'saida' and i.is_revenue), 0),
    'revenue_b2b', coalesce(sum(i.total_value) filter (where i.direction = 'saida' and i.is_revenue and i.is_b2b), 0),
    'purchases',   coalesce(sum(i.total_value) filter (where i.direction = 'entrada'), 0),
    'min_date',    min(i.issue_date) filter (where i.direction = 'saida'),
    'max_date',    max(i.issue_date) filter (where i.direction = 'saida'),
    'purchases_min_date', min(i.issue_date) filter (where i.direction = 'entrada'),
    'purchases_max_date', max(i.issue_date) filter (where i.direction = 'entrada'),
    'mix', coalesce((
      select jsonb_object_agg(m.rt, m.v) from (
        select coalesce(r.rate_type, 'integral') as rt, sum(x.total_value) as v
        from public.audit_items x left join public.tax_rules r on r.id = x.rule_id
        where x.client_id = p_client_id and x.direction = 'saida' and x.is_revenue
        group by 1) m), '{}'::jsonb)
  )
  from public.audit_items i where i.client_id = p_client_id
$$;

-- Fornecedores do cliente (notas de entrada), com o regime do emitente (CRT)
create or replace function public.client_suppliers(p_client_id uuid)
returns table (cnpj text, name text, crt text, purchases numeric, notes bigint)
language sql stable security invoker set search_path = public as $$
  select emitter_cnpj, max(emitter_name), max(emitter_crt), sum(total_value), count(distinct xml_key)
  from public.audit_items
  where client_id = p_client_id and direction = 'entrada' and emitter_cnpj is not null
  group by emitter_cnpj
  order by 4 desc
  limit 300
$$;

revoke execute on function public.client_sim_base(uuid) from public, anon;
revoke execute on function public.client_suppliers(uuid) from public, anon;
grant execute on function public.client_sim_base(uuid), public.client_suppliers(uuid) to authenticated;
