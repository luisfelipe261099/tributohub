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

-- Texto da verificação NCM genérico (heurística ajustada) e gatilho de reauditoria para todos
update public.audit_checks set technical_msg = 'NCM {ncm} genérico (00000000 ou terminado em 000000). Revisar a classificação fiscal do item.' where code = 'NCM_GENERIC';
update public.tax_rules set updated_at = clock_timestamp() + interval '2 seconds' where office_id is null and ncm_prefix = '' and code_type = 'NCM';
