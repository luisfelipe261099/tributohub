import re, sys, json, urllib.request
from playwright.sync_api import sync_playwright, expect

BASE = 'http://localhost:3000'
SHOTS = 'dev/shots'
ZIP = 'public/demo/padaria-central-demo.zip'
errors = []

def shot(page, name, full=False):
    page.screenshot(path=f'{SHOTS}/{name}.png', full_page=full)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, locale='pt-BR')
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: m.type == 'error' and errors.append(f'console: {m.text}'))

    # 1. Cadastro
    page.goto(f'{BASE}/signup')
    page.fill('input[name=office_name]', 'Contabilidade Oliveira & Associados')
    page.fill('input[name=name]', 'Ana Oliveira')
    page.fill('input[name=email]', 'ana@oliveira.com.br')
    page.fill('input[name=password]', 'senha-forte-123')
    page.click('button:has-text("Criar conta")')
    page.wait_for_url('**/settings**')
    print('1 cadastro ok ->', page.url)

    # 2. White-label
    page.fill('input[name=whatsapp]', '(41) 99842-1100')
    page.click('button:has-text("Azul Executivo")')
    page.set_input_files('input[name=logo]', 'dev/fixtures/logo.png')
    page.click('button:has-text("Salvar Identidade Visual")')
    expect(page.get_by_text('Identidade White-Label salva')).to_be_visible(timeout=10000)
    page.wait_for_timeout(500)
    shot(page, '02-settings')
    print('2 white-label ok')

    # 3. Clientes
    page.goto(f'{BASE}/clients/new')
    page.fill('input[name=cnpj]', '12345678000100')
    page.fill('input[name=company_name]', 'Teste CNPJ inválido')
    page.click('button:has-text("Cadastrar cliente")')
    expect(page.get_by_text('CNPJ inválido')).to_be_visible()
    page.fill('input[name=cnpj]', '12345678000195')
    page.fill('input[name=company_name]', 'Padaria Central LTDA')
    page.click('button:has-text("Cadastrar cliente")')
    page.wait_for_url(re.compile(r'/clients/[0-9a-f-]{36}'))
    client_url = page.url.split('?')[0]
    client_id = client_url.rsplit('/', 1)[1]
    print('3 cliente criado', client_id)

    # 4. Upload
    page.click('button:has-text("Novo Upload de XML")')
    page.set_input_files('input[type=file][accept=".zip,.xml,.csv"]', [ZIP, 'dev/fixtures/produtos.csv'])
    shot(page, '04a-upload-modal')
    page.click('button:has-text("Processar")')
    expect(page.get_by_text('Lote processado')).to_be_visible(timeout=30000)
    shot(page, '04b-upload-done')
    print('4 upload:', page.locator('div[role=dialog] p.text-xs').first.inner_text())
    page.click('button:has-text("Abrir Diagnóstico Agora")')
    page.wait_for_timeout(1200)
    shot(page, '05-diagnostico', full=True)

    # 5. CSV
    with page.expect_download() as d:
        page.click('a:has-text("Baixar CSV de De-Para")')
    path = d.value.path()
    csv = open(path, encoding='utf-8-sig').read()
    print('5 csv:', d.value.suggested_filename, len(csv.splitlines()) - 1, 'linhas | header:', csv.splitlines()[0][:90])

    # 6. WhatsApp
    page.click('button:has-text("Copiar msg WhatsApp")')
    page.wait_for_timeout(300)
    shot(page, '06-whatsapp')
    msg = page.locator('div[role=dialog] pre').inner_text()
    page.keyboard.press('Escape')

    # Filtro + marcar corrigido
    page.click('button:has-text("Crítico")')
    n_crit = page.locator('tbody tr').count()
    page.locator('button:has-text("Marcar corrigido")').first.click()
    expect(page.get_by_text('Item marcado como corrigido')).to_be_visible(timeout=10000)
    page.wait_for_timeout(800)
    print('6 filtro crítico:', n_crit, 'linhas; marcou 1 como corrigido')

    # 7. Radar + PDF
    page.click('button:has-text("Radar Comercial B2B")')
    page.wait_for_timeout(300)
    shot(page, '07-radar', full=True)
    rp = ctx.new_page()
    rp.goto(f'{BASE}/report/{client_id}')
    rp.wait_for_load_state('networkidle')
    shot(rp, '08-relatorio-pdf', full=True)
    rp.pdf = None
    rp.close()

    # 8. Portal
    page.click('button:has-text("Portal do Cliente")')
    page.locator('label:has-text("Exibir códigos técnicos") input').check()
    expect(page.get_by_text('Configuração do portal salva')).to_be_visible(timeout=10000)
    shot(page, '09-portal-tab')
    portal_url = page.locator('input[readonly]').input_value()
    print('8 portal url:', portal_url)

    anon = b.new_context(viewport={'width': 1280, 'height': 900})
    pp = anon.new_page()
    pp.on('pageerror', lambda e: errors.append(f'portal pageerror: {e}'))
    pp.goto(portal_url)
    expect(pp.get_by_role('heading', name='O que precisa ser ajustado')).to_be_visible()
    shot(pp, '10-portal-publico', full=True)
    with pp.expect_download() as d2:
        pp.click('a:has-text("Baixar Planilha")')
    print('  portal csv:', d2.value.suggested_filename, len(open(d2.value.path(), encoding='utf-8-sig').read().splitlines()) - 1, 'linhas')
    r = pp.goto(BASE + '/portal/' + 'a' * 48)
    print('  token inválido ->', r.status)
    r = pp.goto(BASE + '/dashboard')
    print('  anônimo em /dashboard ->', pp.url)

    # 9. Segundo cliente + dashboard
    page.goto(f'{BASE}/clients/new')
    page.fill('input[name=cnpj]', '11222333000181')
    page.fill('input[name=company_name]', 'Auto Peças Silva & Filhos')
    page.select_option('select[name=tax_regime]', 'lucro_real')
    page.click('button:has-text("Cadastrar cliente")')
    page.wait_for_url(re.compile(r'/clients/'))
    page.goto(f'{BASE}/dashboard')
    page.wait_for_timeout(500)
    shot(page, '11-dashboard', full=True)
    page.fill('input[placeholder^="Buscar"]', 'auto')
    print('9 busca "auto":', page.locator('tbody tr').count(), 'linha(s)')
    page.goto(f'{BASE}/radar')
    shot(page, '12-radar-lista')

    # 10. Isolamento entre escritórios (RLS)
    ctx2 = b.new_context()
    p2 = ctx2.new_page()
    p2.goto(f'{BASE}/signup')
    p2.fill('input[name=office_name]', 'Escritório Concorrente')
    p2.fill('input[name=email]', 'outro@x.com')
    p2.fill('input[name=password]', 'senha-forte-456')
    p2.click('button:has-text("Criar conta")')
    p2.wait_for_url('**/settings**')
    p2.goto(f'{BASE}/dashboard')
    print('10 outro escritório vê clientes?', p2.locator('tbody tr').count(), '| empty state:', p2.get_by_text('Nenhum cliente cadastrado').is_visible())
    r = p2.goto(f'{BASE}/clients/{client_id}')
    print('   abrir cliente do outro escritório ->', r.status)
    r = p2.request.get(f'{BASE}/api/clients/{client_id}/csv')
    print('   CSV do outro escritório ->', r.status)

    # Mobile
    m = b.new_context(viewport={'width': 390, 'height': 844}, storage_state=ctx.storage_state())
    mp = m.new_page()
    mp.goto(f'{BASE}/dashboard')
    shot(mp, '13-mobile-dashboard')
    b.close()

print('\nERROS NO NAVEGADOR:', json.dumps(errors, ensure_ascii=False, indent=1) if errors else 'nenhum')
print('\nMSG WHATSAPP:\n' + msg)
