import glob, json, os, sys, time
from playwright.sync_api import sync_playwright
B='http://localhost:3000'; S='/home/claude/tributohub/dev/shots3'; os.makedirs(S, exist_ok=True)
erros=[]; ok=[]
def passo(n, c=True, x=''):
    ok.append((n, bool(c))); print(('OK   ' if c else 'FALHA ')+n, x)
with sync_playwright() as p:
    b=p.chromium.launch()
    c=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo', permissions=['clipboard-read','clipboard-write'])
    g=c.new_page(); g.on('pageerror', lambda e: erros.append(str(e))); g.on('console', lambda m: erros.append(m.text) if m.type=='error' else None)
    g.goto(B+'/para/esk-inteligencia-contabil?c=0F766E', wait_until='networkidle'); time.sleep(1)
    passo('nome no título', 'Esk Inteligência Contábil' in g.locator('h1').inner_text(), g.locator('h1').inner_text()); passo('title', 'Esk Inteligência Contábil' in g.title(), g.title())
    og=g.locator('meta[property="og:image"]').get_attribute('content'); r=c.request.get(og.replace('https://localhost','http://localhost')); open(S+'/og-escritorio.png','wb').write(r.body()); passo('imagem de prévia', r.status==200, f'{len(r.body())//1024} KB')
    g.screenshot(path=S+'/01-topo.png'); g.screenshot(path=S+'/02-exemplo-inteira.png', full_page=True)
    larg=g.evaluate('document.documentElement.scrollWidth'); passo('sem rolagem lateral', larg<=390, larg)
    t=time.time(); g.set_input_files('input[type=file]', sorted(glob.glob('/home/claude/tributohub/dev/extratos/*.pdf'))+['/home/claude/tributohub/package.json'])
    g.wait_for_function("document.querySelector('#carteira h2').innerText.startsWith('Sua carteira')", timeout=30000); time.sleep(1.2)
    passo('leu os extratos', g.locator('#carteira .cli').count()==9, f"{g.locator('#carteira .cli').count()} em {time.time()-t:.1f}s"); print('     ', g.locator('#carteira .cabeca .miudo').inner_text()); passo('avisa arquivo errado', g.locator('[role=alert]').count()>0, g.locator('.caixa[role=alert]').inner_text().replace('\n',' '))
    g.screenshot(path=S+'/03-carteira.png'); 
    cli=g.locator('.cli', has_text='Clinica Vida Leve'); cli.get_by_text('Ver a conta').click(); time.sleep(.3); cli.scroll_into_view_if_needed(); g.screenshot(path=S+'/04-conta.png'); print('     ', cli.locator('.conta dl').inner_text().replace('\n',' | '))
    zap=cli.locator('a.zap').get_attribute('href'); passo('link do WhatsApp', zap.startswith('https://wa.me/?text='))
    link=cli.get_by_text('Ver página do cliente').get_attribute('href'); print('     link', len(link), link[:120])
    with g.expect_download() as d: g.get_by_text('Baixar planilha').click()
    d.value.save_as(S+'/planilha.csv'); passo('planilha', open(S+'/planilha.csv', encoding='utf-8-sig').read().count('\n')>=9)
    cli.locator('input[type=checkbox]').check(); time.sleep(.3); passo('por fora', '10,4%' in cli.inner_text()); linkf=cli.get_by_text('Ver página do cliente').get_attribute('href'); cli.locator('input[type=checkbox]').uncheck()
    g.reload(wait_until='networkidle'); time.sleep(.8); passo('lembra a carteira', g.locator('#carteira .cli').count()==9)
    g.screenshot(path=S+'/05-carteira-inteira.png', full_page=True)
    g.get_by_text('Digitar ou colar lista').click(); g.fill('#d-lista','Padaria Nova; comércio; 1.200.000\nObra Boa; anexo IV; 880.000'); g.get_by_role('button', name='Calcular a lista').click(); time.sleep(.6); passo('colar lista', g.locator('#carteira .cli').count()==11)
    # página do cliente
    q=c.new_page(); q.on('pageerror', lambda e: erros.append('credito: '+str(e)))
    q.goto(link, wait_until='networkidle'); time.sleep(.9); q.screenshot(path=S+'/06-cliente.png', full_page=True); passo('página do cliente', 'Clinica Vida Leve' in q.locator('h1').inner_text())
    q.get_by_text('Copiar CBS').click(); passo('copiar CBS', q.evaluate('navigator.clipboard.readText()').count(',')==1, q.evaluate('navigator.clipboard.readText()'))
    q.get_by_role('tab').nth(1).click(); time.sleep(.7); q.fill('#v-compra',''); q.locator('#v-compra').press_sequentially('2500000'); time.sleep(.3); q.screenshot(path=S+'/07-comprador.png', full_page=True); print('     ', q.locator('#p-compra').inner_text().replace('\n',' | ')[:420])
    r=c.request.get(q.locator('meta[property="og:image"]').get_attribute('content').replace('https://localhost','http://localhost')); open(S+'/og-credito.png','wb').write(r.body()); passo('prévia do cliente', r.status==200, f'{len(r.body())//1024} KB')
    q.goto(linkf, wait_until='networkidle'); time.sleep(.7); q.screenshot(path=S+'/08-por-fora.png', full_page=True); passo('por fora abre no comprador', q.locator('#p-compra').count()==1)
    r=q.goto(B+'/credito/abcabcabcabcabcabcabcabc'); passo('link inválido dá 404', r.status==404)
    # convite
    v=c.new_page(); v.goto(B+'/convite', wait_until='networkidle'); v.fill('#c-nome','JAContabilidade'); v.fill('#c-pessoa','Jady'); v.locator('.cor').nth(2).click(); time.sleep(1.5); v.screenshot(path=S+'/09-convite.png', full_page=True); h=v.locator('a.zap').get_attribute('href'); passo('convite', 'jacontabilidade' in h and 'JAContabilidade' in h)
    # contato
    g.fill('#k-nome','Teste Local'); g.fill('#k-email','teste@local.test'); g.fill('#k-cli','70'); g.get_by_role('button', name='Entrar na primeira turma').click(); g.get_by_text('Contato recebido').wait_for(timeout=8000); passo('contato gravado')
    # telas largas
    w=b.new_context(viewport={'width':1360,'height':860}, locale='pt-BR'); k=w.new_page(); k.goto(B+'/para/esk-inteligencia-contabil?c=0F766E', wait_until='networkidle'); time.sleep(1); k.screenshot(path=S+'/10-desktop.png', full_page=True)
    passo('sem erro de página', not erros, erros[:4]); b.close()
print(sum(1 for _,x in ok if x),'/',len(ok))
