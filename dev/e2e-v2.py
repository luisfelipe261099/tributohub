import re, subprocess
from playwright.sync_api import sync_playwright, expect

BASE = 'http://localhost:3000'
S = 'dev/shots2'
DB = 'postgresql://postgres@localhost:54322/postgres'
errors = []
def sql(q):
    return subprocess.run(['psql', DB, '-tAc', q], capture_output=True, text=True, check=True).stdout.strip()
def shot(page, name, full=False):
    page.screenshot(path=f'{S}/{name}.png', full_page=full)
def watch(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: m.type == 'error' and 'favicon' not in m.text and errors.append(f'console: {m.text}'))

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='pt-BR')
    page = ctx.new_page(); watch(page)

    # 1. Diagnóstico grátis (sem login)
    page.goto(f'{BASE}/diagnostico')
    shot(page, '01-diag-hero')
    page.click('text=Testar com notas de exemplo')
    expect(page.get_by_text('Prontidão para 2027')).to_be_visible(timeout=20000)
    expect(page.get_by_text(re.compile(r'Mais \d+ produto'))).to_be_visible()
    shot(page, '02-diag-result', full=True)
    page.fill('input[name=name]', 'Carla Teste')
    page.fill('input[name=office_name]', 'Contábil Carla')
    page.fill('input[name=email]', 'carla@contabil.com.br')
    page.select_option('select[name=clients_count]', '60')
    page.click('button:has-text("Ver diagnóstico completo")')
    expect(page.get_by_text('Diagnóstico liberado')).to_be_visible(timeout=10000)
    expect(page.get_by_text('sugerido 200003').first).to_be_visible()
    shot(page, '03-diag-unlocked', full=True)
    lead = sql("select name||'|'||office_name||'|'||email||'|'||clients_count||'|'||(diagnostic->>'score') from leads")
    assert lead.startswith('Carla Teste|Contábil Carla|carla@contabil.com.br|60|'), lead
    href = page.get_attribute('a:has-text("Criar conta grátis")', 'href')
    assert 'escritorio=Cont' in href and 'email=carla' in href, href
    print('1 diagnóstico + lead ok', lead)

    # 2. Cadastro com prefill e clientes de exemplo
    page.goto(BASE + href)
    assert page.input_value('input[name=office_name]') == 'Contábil Carla'
    page.fill('input[name=email]', 'ana@oliveira.com.br')
    page.fill('input[name=office_name]', 'Contabilidade Oliveira')
    page.fill('input[name=name]', 'Ana Oliveira')
    page.fill('input[name=password]', 'senha-forte-123')
    page.click('button:has-text("Criar conta")')
    page.wait_for_url('**/settings**')
    page.evaluate("Object.keys(localStorage).forEach(k => k.startsWith('th_tour') && localStorage.setItem(k, '1'))")
    page.evaluate("localStorage.setItem('th_tour_v1_' + 'x', '1')")
    page.goto(f'{BASE}/dashboard')
    # fecha o tour se abrir
    if page.locator('text=Pular').count(): page.click('text=Pular')
    page.click('button:has-text("Carregar clientes de exemplo")')
    expect(page.get_by_text('Mercado Bom Preço LTDA (exemplo)')).to_be_visible(timeout=30000)
    expect(page.get_by_text('Seu retorno com a plataforma')).to_be_visible()
    shot(page, '04-dashboard')
    print('2 cadastro + exemplos ok')

    padaria = sql("select id from clients where company_name like 'Padaria%'")
    mercado = sql("select id from clients where company_name like 'Mercado%'")

    # 3. Simulação (regime normal)
    page.goto(f'{BASE}/clients/{mercado}?tab=simulacao')
    expect(page.get_by_text('Resultado em 2033')).to_be_visible()
    shot(page, '05-sim-mercado', full=True)
    rev = page.locator('input[inputmode=numeric]').first
    rev.fill('2400000')
    page.click('button:has-text("Salvar"):not(:has-text("PDF"))')
    expect(page.get_by_text('Premissas salvas')).to_be_visible()
    assert sql(f"select sim_settings->>'annualRevenue' from clients where id='{mercado}'") == '2400000'
    page.goto(f'{BASE}/report/{mercado}/simulacao')
    expect(page.get_by_text('Faturamento anual R$')).to_be_visible()
    assert re.search(r'R\$\s?2\.400\.000', page.inner_text('body')), 'faturamento no PDF'
    shot(page, '06-sim-pdf', full=True)
    print('3 simulação + PDF ok')

    # 4. Fornecedores
    page.goto(f'{BASE}/clients/{mercado}?tab=fornecedores')
    expect(page.get_by_text('LATICINIOS SERRA VERDE ME')).to_be_visible()
    expect(page.get_by_text('JOAO HORTIFRUTI MEI')).to_be_visible()
    shot(page, '07-fornecedores', full=True)
    print('4 fornecedores ok')

    # 5. Simples: dentro x fora
    page.goto(f'{BASE}/clients/{padaria}?tab=simulacao')
    expect(page.get_by_text('Crédito que os clientes PJ recebem — IBS/CBS por fora')).to_be_visible()
    shot(page, '08-sim-simples', full=True)
    print('5 simulação Simples ok')

    # 6. Tarefas e responsável
    page.goto(f'{BASE}/clients/{padaria}?tab=tarefas')
    page.select_option('select[aria-label="Responsável pelo cliente"]', label='Ana Oliveira')
    expect(page.get_by_text('Responsável atualizado')).to_be_visible()
    page.fill('input[aria-label="Nova tarefa"]', 'Pedir ao suporte do ERP para corrigir o NCM das sacolas')
    page.select_option('select[aria-label="Responsável da tarefa"]', label='Ana Oliveira')
    page.fill('input[aria-label="Prazo"]', '2026-12-30')
    page.click('button:has-text("Adicionar")')
    expect(page.get_by_text('Tarefa criada')).to_be_visible()
    expect(page.get_by_role('button', name=re.compile('Tarefas'))).to_contain_text('(1)')
    page.goto(f'{BASE}/dashboard')
    expect(page.get_by_text('Pedir ao suporte do ERP')).to_be_visible()
    page.click('button:has-text("Meus clientes")')
    expect(page.get_by_text('Mercado Bom Preço LTDA (exemplo)')).to_have_count(0)
    expect(page.get_by_text('Padaria Central LTDA (exemplo)').first).to_be_visible()
    print('6 tarefas + meus clientes ok')

    # 7. Regra do escritório -> reauditoria + alerta
    before = sql(f"select health_score from clients where id='{padaria}'")
    page.goto(f'{BASE}/regras')
    page.fill('input[name=prefix]', '0409')
    page.fill('input[name=cclasstrib]', '000001')
    page.fill('input[name=description]', 'Mel tributação integral (teste)')
    page.click('button:has-text("Adicionar")')
    expect(page.get_by_text(re.compile(r'Regra criada\. \d+ item'))).to_be_visible(timeout=20000)
    after = sql(f"select health_score from clients where id='{padaria}'")
    assert int(after) > int(before), (before, after)
    page.goto(f'{BASE}/alertas')
    expect(page.get_by_text('Padaria Central LTDA (exemplo): diagnóstico atualizado')).to_be_visible()
    shot(page, '09-alertas')
    page.click('button:has-text("Marcar todos como lidos")')
    page.wait_for_timeout(800)
    assert sql("select count(*) from alerts where read_at is null") == '0'
    print('7 regra do escritório', before, '->', after, 'ok')

    # 8. Regra global muda -> reauditoria automática na próxima visita
    sql("update tax_rules set expected_cclasstrib='000001' where office_id is null and ncm_prefix='09012'")
    page.goto(f'{BASE}/dashboard')
    page.wait_for_timeout(500)
    n = sql("select count(*) from alerts where read_at is null and body like 'As regras de classificação%'")
    assert int(n) >= 1, n
    page.reload()
    expect(page.locator('a[aria-label*="alertas não lidos"]')).to_be_visible()
    sql("update tax_rules set expected_cclasstrib='200003' where office_id is null and ncm_prefix='09012'")
    print('8 regra global -> alertas', n, 'ok')

    # 9. Relatório mensal e portal com evolução
    sql(f"insert into score_snapshots (client_id, office_id, taken_on, health_score, semaphore_status, open_issues) select id, office_id, current_date - 40, 38, 'vermelho', 9 from clients where id='{padaria}' on conflict do nothing")
    page.goto(f'{BASE}/report/{padaria}/mensal')
    expect(page.get_by_text('Evolução (últimos 6 meses)')).to_be_visible()
    shot(page, '10-mensal', full=True)
    token = sql(f"select portal_token from clients where id='{padaria}'")
    page.goto(f'{BASE}/portal/{token}')
    expect(page.get_by_text('Sua evolução')).to_be_visible()
    shot(page, '11-portal', full=True)
    print('9 mensal + portal ok')

    # 10. Equipe: convite e entrada
    page.goto(f'{BASE}/equipe')
    page.fill('input[aria-label="E-mail da pessoa"]', 'bruno@oliveira.com.br')
    page.click('button:has-text("Gerar convite")')
    expect(page.get_by_text('Link de convite')).to_be_visible()
    link = page.locator('p.font-mono').first.inner_text()
    shot(page, '12-equipe')
    ctx2 = b.new_context(viewport={'width': 1280, 'height': 860}, locale='pt-BR')
    p2 = ctx2.new_page(); watch(p2)
    p2.goto(link)
    expect(p2.get_by_text('Entrar na equipe de Contabilidade Oliveira')).to_be_visible()
    assert p2.input_value('input[name=email]') == 'bruno@oliveira.com.br'
    p2.fill('input[name=name]', 'Bruno Lima')
    p2.fill('input[name=password]', 'senha-forte-456')
    p2.click('button:has-text("Criar conta")')
    p2.wait_for_url('**/dashboard**')
    expect(p2.get_by_text('Padaria Central LTDA (exemplo)').first).to_be_visible()
    assert sql("select count(*) from offices") == '1'
    assert sql("select role from users where email='bruno@oliveira.com.br'") == 'member'
    p2.goto(f'{BASE}/equipe')
    expect(p2.get_by_text('Convidar pessoa')).to_have_count(0)
    page.goto(f'{BASE}/alertas')
    expect(page.get_by_text('Nova pessoa na equipe')).to_be_visible()
    # link reutilizado não funciona
    p3 = b.new_context().new_page()
    p3.goto(link)
    expect(p3.get_by_text('Este convite expirou ou já foi usado')).to_be_visible()
    page.goto(f'{BASE}/equipe')
    page.once('dialog', lambda d: d.accept())
    page.click('button[title="Remover da equipe"]')
    expect(page.get_by_text('Pessoa removida')).to_be_visible()
    assert sql("select count(*) from users") == '1'
    print('10 equipe ok')

    # 11. Premissas de retorno
    page.goto(f'{BASE}/settings')
    page.fill('input[name=consulting_fee]', '2500')
    page.click('button:has-text("Salvar Identidade Visual")')
    expect(page.get_by_text('Identidade White-Label salva')).to_be_visible()
    page.goto(f'{BASE}/dashboard')
    expect(page.get_by_text(re.compile(r'× R\$\s?2\.500'))).to_be_visible()
    print('11 premissas ROI ok')

    # 12. Segurança: anônimo não lê leads nem usa RPC interna
    import urllib.request, json
    anon = open('.env.local').read().split('NEXT_PUBLIC_SUPABASE_ANON_KEY=')[1].split()[0]
    def anon_get(path):
        try:
            with urllib.request.urlopen(urllib.request.Request('http://localhost:54321/rest/v1/' + path, headers={'apikey': anon, 'Authorization': 'Bearer ' + anon})) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()
    st, body = anon_get('leads?select=*')
    assert st != 200 or body == '[]', (st, body)
    st, body = anon_get('tax_rules?select=office_id&office_id=not.is.null')
    assert st != 200 or body == '[]', (st, body)
    print('12 segurança anon ok')

    # 13. Celular
    m = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, locale='pt-BR').new_page(); watch(m)
    m.goto(f'{BASE}/diagnostico'); shot(m, '13-mobile-diag', full=True)
    print('13 mobile ok')

print('ERROS:', errors if errors else 'nenhum')
