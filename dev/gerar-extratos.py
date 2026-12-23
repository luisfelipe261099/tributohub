"""Gera extratos SINTÉTICOS do Simples (empresas fictícias) no desenho do PGDAS-D, para testar o leitor."""
import os, sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.utils import simpleSplit
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'extratos')
os.makedirs(OUT, exist_ok=True)
br = lambda v: f"{v:,.2f}".replace(',', 'X').replace('.', ',').replace('X', '.')
def mes(a, m, n):
    t = a * 12 + m - 1 + n
    return f"{t % 12 + 1:02d}/{t // 12}"
REVENDA = 'Revenda de mercadorias, exceto para o exterior - Sem substituição tributária/tributação monofásica/antecipação com encerramento de tributação (o substituto tributário do ICMS deve utilizar essa opção)'
REVENDA_ST = 'Revenda de mercadorias, exceto para o exterior - Com substituição tributária/tributação monofásica/antecipação com encerramento de tributação (o substituído tributário do ICMS deve utilizar essa opção)'
INDUSTRIA = 'Venda de mercadorias industrializadas pelo contribuinte, exceto para o exterior - Sem substituição tributária/tributação monofásica/antecipação com encerramento de tributação (o substituto tributário do ICMS deve utilizar essa opção)'
SERV3 = 'Prestação de Serviços, exceto para o exterior - Não sujeitos ao fator “r” e tributados pelo Anexo III, sem retenção/substituição tributária de ISS, com ISS devido ao próprio Município do estabelecimento'
SERVR = 'Prestação de Serviços, exceto para o exterior - Sujeitos ao fator “r”, sem retenção/substituição tributária de ISS, com ISS devido ao próprio Município do estabelecimento'
SERV4 = 'Prestação de Serviços, exceto para o exterior - Sujeitos ao Anexo IV, sem retenção/substituição tributária de ISS, com ISS devido ao próprio Município do estabelecimento'
OBRA4 = 'Prestação de Serviços relacionados nos subitens 7.02, 7.05 e 16.1 da lista anexa à LC 116/2003, exceto para o exterior - Serviços da área da construção civil relacionados nos subitens 7.02 e 7.05 da lista anexa à LC 116/2003 e tributados pelo Anexo IV, sem retenção/substituição tributária de ISS, com ISS devido ao próprio Município do estabelecimento'
SERVEXT = 'Prestação de Serviços para o exterior - Sujeitos ao fator “r”'

def gerar(arq, nome, cnpj, pa, base, variacao, ativ, folha=None, abertura='10/05/2014', meses=12, quebra=False):
    a, m = pa
    ant = [round(base * (1 + variacao * ((i * 7) % 5 - 2) / 10), 2) for i in range(meses)]
    rpa = round(sum(v for _, v in ativ), 2)
    rbt = round(sum(ant), 2)
    c = canvas.Canvas(os.path.join(OUT, arq), pagesize=A4)
    W, H = A4
    y = [H - 40]
    def ln(txt, x=40, size=8, bold=False, dy=11):
        c.setFont('Helvetica-Bold' if bold else 'Helvetica', size)
        c.drawString(x, y[0], txt)
        y[0] -= dy
        if y[0] < 50:
            c.showPage(); y[0] = H - 40
    def vals(v1, v2, v3, yy):
        c.setFont('Helvetica', 8)
        for x, v in ((330, v1), (430, v2), (550, v3)):
            c.drawRightString(x, yy, br(v))
    ln('Programa Gerador do Documento de Arrecadação do Simples Nacional - Declaratório', bold=True, size=9)
    ln('Extrato do Simples Nacional', bold=True, size=11, dy=16)
    ln('1) Informações do Contribuinte', bold=True)
    ln(f'CNPJ Matriz: {cnpj}')
    ln(f'Nome empresarial: {nome}')
    ln(f'Data de abertura no CNPJ: {abertura}')
    ln('Regime de Apuração: Competência'); ln('Optante pelo Simples Nacional: Sim', dy=15)
    ln('2) Informações da Apuração', bold=True)
    ln(f'Período de Apuração (PA): {m:02d}/{a}', dy=15)
    ln('2.1) Discriminativo de Receitas', bold=True)
    c.setFont('Helvetica', 8); c.drawString(40, y[0], 'Total de Receitas Brutas (R$)'); c.drawRightString(330, y[0], 'Mercado Interno'); c.drawRightString(430, y[0], 'Mercado Externo'); c.drawRightString(550, y[0], 'Total'); y[0] -= 12
    vals(rpa, 0, rpa, y[0]); ln('Receita Bruta do PA (RPA) - Competência')
    if quebra:  # rótulo em duas linhas com os valores no meio, como em algumas versões
        vals(rbt, 0, rbt, y[0] - 5); ln('Receita bruta acumulada nos doze meses anteriores ao PA', dy=10); ln('(RBT12)')
        vals(0, 0, 0, y[0] - 5); ln('Receita bruta acumulada nos doze meses anteriores ao PA', dy=10); ln('proporcionalizada (RBT12p)')
    else:
        vals(rbt, 0, rbt, y[0]); ln('Receita bruta acumulada nos doze meses anteriores ao PA (RBT12)')
        vals(0, 0, 0, y[0]); ln('Receita bruta acumulada nos doze meses anteriores ao PA proporcionalizada (RBT12p)', size=6)
    vals(rbt * .8, 0, rbt * .8, y[0]); ln('Receita bruta acumulada no ano-calendário corrente (RBA)')
    vals(rbt * .9, 0, rbt * .9, y[0]); ln('Receita bruta acumulada no ano-calendário anterior (RBAA)')
    ln('Limite de receita bruta proporcionalizado   4.800.000,00   4.800.000,00', dy=15)
    ln('2.2) Receitas Brutas Anteriores (R$)', bold=True)
    def tabela(vs):
        for i, v in enumerate(vs):
            col = i % 4
            c.setFont('Helvetica', 8); c.drawString(40 + col * 130, y[0], mes(a, m, i - meses)); c.drawRightString(150 + col * 130, y[0], br(v))
            if col == 3 or i == len(vs) - 1: y[0] -= 11
    ln('2.2.1) Mercado Interno', bold=True); tabela(ant)
    ln('2.2.2) Mercado Externo', bold=True); tabela([0] * meses)
    ln('2.3) Folha de Salários Anteriores (R$)', bold=True)
    if folha:
        tabela([folha] * meses); ln(f'2.3.1) Total de Folhas de Salários Anteriores (R$)   {br(folha * meses)}')
        ln(f'2.4) Fator r   Fator r = {folha * meses / rbt:.2f}'.replace('.', ',', 0))
    else:
        ln('Nenhuma'); ln('2.4) Fator r   Fator r = Não se aplica')
    y[0] -= 4
    ln('2.5) Valores Fixos', bold=True); ln('Nenhum')
    ln('2.7) Informações da Declaração por Estabelecimento', bold=True)
    ln(f'CNPJ Estabelecimento: {cnpj}'); ln('Município: CURITIBA   UF: PR')
    ln('Sublimite de Receita Anual: 3.600.000,00   Impedido de recolher ICMS/ISS no DAS: Não', dy=14)
    for desc, v in ativ:
        ln('Valor do Débito por Tributo para a Atividade (R$):', bold=True)
        for parte in simpleSplit(desc, 'Helvetica', 8, 510): ln(parte, dy=10)
        ln(f'Receita Bruta Informada: R$ {br(v)}')
        ln('IRPJ   CSLL   COFINS   PIS/Pasep   INSS/CPP   ICMS   IPI   ISS   Total'); ln('100,00   80,00   300,00   60,00   900,00   700,00   0,00   0,00   2.140,00', dy=14)
    ln('3) Informações da Recepção da Declaração', bold=True)
    c.showPage(); c.save()

P = (2026, 11)
gerar('padaria-sol-nascente.pdf', 'PADARIA SOL NASCENTE LTDA', '11.222.333/0001-81', P, 100000, .2, [(REVENDA, 82000.0), (REVENDA_ST, 21000.0)])
gerar('metalurgica-aurora.pdf', 'METALURGICA AURORA INDUSTRIA LTDA', '22.333.444/0001-81', P, 210000, .3, [(INDUSTRIA, 205000.0)], quebra=True)
gerar('clinica-vida-leve.pdf', 'CLINICA VIDA LEVE LTDA', '33.444.555/0001-81', P, 52000, .1, [(SERVR, 51000.0)], folha=15100.0)
gerar('estudio-pixel.pdf', 'ESTUDIO PIXEL MARKETING LTDA', '44.555.666/0001-81', P, 26000, .2, [(SERVR, 27000.0), (SERVEXT, 9000.0)], folha=5200.0)
gerar('reformas-horizonte.pdf', 'REFORMAS HORIZONTE LTDA', '55.666.777/0001-81', P, 74000, .4, [(OBRA4, 70000.0)], quebra=True)
gerar('auto-center-uniao.pdf', 'AUTO CENTER UNIAO LTDA', '66.777.888/0001-81', P, 95000, .1, [(REVENDA_ST, 60000.0), (SERV3, 38000.0)])
gerar('distribuidora-serra.pdf', 'DISTRIBUIDORA SERRA LTDA', '77.888.999/0001-81', P, 312000, .1, [(REVENDA, 320000.0)])
gerar('loja-recem-aberta.pdf', 'LOJA RECEM ABERTA LTDA', '88.999.111/0001-81', P, 20000, .2, [(REVENDA, 22000.0)], abertura='15/06/2026', meses=5)
gerar('padaria-janeiro.pdf', 'PADARIA COM JANEIRO LTDA', '99.111.222/0001-81', (2027, 1), 100000, .2, [(REVENDA, 104000.0)])
print(sorted(os.listdir(OUT)))
