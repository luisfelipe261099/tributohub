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
 'NCM {ncm} genérico (00000000 ou terminado em 0000). Revisar a classificação fiscal do item.',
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
-- 10. Perfil e primeiro acesso
-- ---------------------------------------------------------------------
alter table public.users add column if not exists onboarding_completed_at timestamptz;

drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.users from authenticated;
grant update (name, onboarding_completed_at) on public.users to authenticated;
