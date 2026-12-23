/** Testes do motor: npx tsx scripts/test-engine.ts */
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { buildDemoFiles, DEMO_CNPJ } from './make-demo';
import { collectXmlFiles } from '../src/lib/fiscal/ingest/unzip';
import { parseFiscalXml } from '../src/lib/fiscal/xml/parse';
import { runAudit } from '../src/lib/fiscal/engine';
import { summarize } from '../src/lib/fiscal/audit/score';
import { buildDeParaCsv, buildWhatsappMessage } from '../src/lib/fiscal/output/outputs';
import { isValidCnpj } from '../src/lib/format';
import type { AuditCheck, TaxRule } from '../src/lib/fiscal/types';
import { simulate, defaultPremises, mergePremises, analyzeSuppliers, annualizeFactor, ratesForYear, typicalSimplesCredit } from '../src/lib/fiscal/simulate';
import { aliquotaSimples, parcelaIbsCbs, proximaJanela, type Anexo } from '../src/lib/fiscal/simples';
import { revalidate, summarizeChanges, type StoredItem } from '../src/lib/fiscal/audit/reaudit';
import { buildSupplierFiles } from '../src/lib/demo';
import { aliquotaDaNota, janela } from '../src/lib/aliquota/calculo';
import { calcular, clienteDaLista, clienteDoExtrato } from '../src/lib/aliquota/carteira';
import { codificar, decodificar } from '../src/lib/aliquota/codigo';
import { lerExtrato } from '../src/lib/aliquota/extrato';
import { lerLista } from '../src/lib/aliquota/lista';
import { mensagemDoCliente, paginaDoResultado } from '../src/lib/aliquota/mensagem';

const rules: TaxRule[] = [
  ['', '000001', 'NCM'], ['19059090', '200003', 'NCM'], ['09012', '200003', 'NCM'], ['0401', '200003', 'NCM'],
  ['1101', '200003', 'NCM'], ['0409', '200034', 'NCM'], ['220210', '000001', 'NCM'], ['', '000001', 'NBS'],
].map(([p, c, t], i) => ({
  id: `r${i}`, office_id: null, code_type: t as 'NCM', ncm_prefix: p!, expected_cclasstrib: c!,
  rate_type: 'x', description: 'x', also_selective_tax: p === '220210',
}));
const sev = { OK: 'ok', NCM_INVALID: 'critico', NCM_GENERIC: 'atencao', IBSCBS_MISSING: 'atencao', CCLASSTRIB_MISSING: 'critico', CST_MISMATCH: 'critico', CCLASSTRIB_MISMATCH: 'critico', BENEFIT_UNVERIFIED: 'atencao' } as const;
const checks: AuditCheck[] = Object.entries(sev).map(([code, severity]) => ({
  code, severity, title: code, technical_msg: `${code} {ncm} {encontrado}->{sugerido}`, simple_msg: `Ajustar {descricao}`,
}));

let passed = 0;
const t = (name: string, fn: () => void) => { fn(); passed++; console.log(`  ✓ ${name}`); };

const demo = buildDemoFiles();
const zip = zipSync(Object.fromEntries(demo.map((f) => [`pasta/${f.name}`, strToU8(f.xml)])));

t('CNPJ demo é válido', () => assert.ok(isValidCnpj(DEMO_CNPJ)));

t('unzip extrai todos os XMLs', () => {
  const { xmls, errors } = collectXmlFiles([{ name: 'lote.zip', bytes: zip }, { name: 'x.pdf', bytes: new Uint8Array(3) }]);
  assert.equal(xmls.length, demo.length);
  assert.equal(errors.length, 1);
});

t('parse NF-e: chave, destinatário PJ, NCM com zero à esquerda, IBSCBS', () => {
  const pj = demo.find((f) => f.xml.includes('<CNPJ>33402771'))!;
  const r = parseFiscalXml(pj.xml);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.key.length, 44);
  assert.equal(r.doc.recipientType, 'PJ');
  assert.equal(r.doc.emitterCnpj, DEMO_CNPJ);
  for (const it of r.doc.items) assert.ok(typeof it.ncm === 'string');
  const leite = demo.map((f) => parseFiscalXml(f.xml)).flatMap((x) => (x.ok ? x.doc.items : [])).find((i) => i.itemCode === 'LEI01')!;
  assert.equal(leite.ncm, '04012010');
  assert.deepEqual(leite.ibscbs, { cst: '200', cClassTrib: '200003' });
  const ref = demo.map((f) => parseFiscalXml(f.xml)).flatMap((x) => (x.ok ? x.doc.items : [])).find((i) => i.itemCode === 'REF01')!;
  assert.equal(ref.ibscbs, null);
});

t('parse NFS-e nacional com grupo IBSCBS', () => {
  const r = parseFiscalXml(demo.find((f) => f.name.startsWith('nfse'))!.xml);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.doc.docType, 'NFSE');
  assert.equal(r.doc.items[0]!.nbs, '101051000');
  assert.equal(r.doc.items[0]!.totalValue, 4800);
  assert.equal(r.doc.items[0]!.ibscbs?.cClassTrib, '000001');
});

t('evento é ignorado e XML corrompido vira erro', () => {
  const ev = parseFiscalXml(demo.find((f) => f.name.startsWith('evento'))!.xml);
  assert.ok(!ev.ok && ev.ignored);
  const bad = parseFiscalXml(demo.find((f) => f.name.startsWith('arquivo'))!.xml);
  assert.ok(!bad.ok && !bad.ignored);
});

const result = runAudit(collectXmlFiles([{ name: 'lote.zip', bytes: zip }]).xmls, DEMO_CNPJ, rules, checks);

t('auditoria classifica os itens corretamente', () => {
  assert.equal(result.ignoredFiles, 1);
  assert.equal(result.failedFiles, 1);
  const by = (code: string) => result.rows.filter((r) => r.item_code === code);
  for (const r of by('PAO01')) { assert.equal(r.severity, 'critico'); assert.equal(r.suggested_cclasstrib, '200003'); assert.ok(r.check_codes.includes('CCLASSTRIB_MISMATCH')); }
  for (const r of by('LEI01')) assert.equal(r.severity, 'ok');
  for (const r of by('REF01')) { assert.equal(r.severity, 'atencao'); assert.ok(r.issue_message.includes('Imposto Seletivo')); }
  for (const r of by('SAC01')) assert.ok(r.check_codes.includes('NCM_INVALID'));
  for (const r of by('BOL01')) assert.ok(r.check_codes.includes('CST_MISMATCH'));
  for (const r of by('MEL01')) assert.equal(r.suggested_cclasstrib, '200034');
  assert.ok(result.rows.every((r) => r.direction === 'saida'));
});

t('score, semáforo e radar B2B', () => {
  const rev = result.rows.filter((r) => r.is_revenue);
  const stats = {
    total_items: result.rows.length,
    ok_items: result.rows.filter((r) => r.severity === 'ok').length,
    warn_items: result.rows.filter((r) => r.severity === 'atencao').length,
    crit_items: result.rows.filter((r) => r.severity === 'critico').length,
    revenue_total: rev.reduce((a, r) => a + r.total_value, 0),
    revenue_b2b: rev.filter((r) => r.is_b2b).reduce((a, r) => a + r.total_value, 0),
  };
  const s = summarize(stats, 'simples_nacional', 40);
  console.log('    ', JSON.stringify({ ...stats, ...s }));
  assert.ok(s.health_score !== null && s.health_score < 70);
  assert.equal(s.semaphore_status, 'vermelho');
  assert.ok(s.b2b_revenue_percent! > 40 && s.b2b_opportunity);
  assert.equal(summarize({ ...stats, total_items: 0 }, 'lucro_real', 40).semaphore_status, 'sem_dados');
  assert.equal(summarize({ total_items: 100, ok_items: 100, warn_items: 0, crit_items: 0, revenue_total: 1, revenue_b2b: 0 }, 'lucro_real', 40).semaphore_status, 'verde');
});

t('CSV De-Para com BOM, ; e proteção contra fórmula', () => {
  const csv = buildDeParaCsv([{ item_code: '=HYPERLINK()', ncm: '19059090', description: 'Pão "francês"', found_cclasstrib: '000001', suggested_cclasstrib: '200003', severity: 'critico', issue_message: 'x', simple_message: 'y', occurrences: 3, total_value: 10.5 }]);
  assert.ok(csv.startsWith('\uFEFF"Codigo_Produto";'));
  assert.ok(csv.includes(`"'=HYPERLINK()"`));
  assert.ok(csv.includes('"Pão ""francês"""'));
  assert.ok(csv.includes('"10,50"'));
});

t('mensagem de WhatsApp', () => {
  const msg = buildWhatsappMessage({ officeName: 'Escritório X', companyName: 'Padaria', portalUrl: 'https://x/portal/abc', findings: [{ item_code: 'a', ncm: '1', description: 'Pão', found_cclasstrib: '', suggested_cclasstrib: '', severity: 'critico', issue_message: '', simple_message: 'Ajustar o pão', occurrences: 1, total_value: 1 }] });
  assert.ok(msg.includes('*1 ajuste(s)*') && msg.includes('Ajustar o pão') && msg.includes('https://x/portal/abc'));
});

t('transição: alíquotas por ano', () => {
  const p = { cbsRate: 0.105, ibsRate: 0.187 };
  assert.deepEqual(ratesForYear(p, 2026), { cbs: 0, ibs: 0 });
  const y27 = ratesForYear(p, 2027);
  assert.ok(Math.abs(y27.cbs - 0.104) < 1e-9 && Math.abs(y27.ibs - 0.001) < 1e-9);
  assert.ok(Math.abs(ratesForYear(p, 2030).ibs - 0.0374) < 1e-9);
  assert.ok(Math.abs(ratesForYear(p, 2033).ibs - 0.187) < 1e-9);
});

t('simulador regime normal: 2026 = base, CBS só a partir de março de 2027, ICMS some em 2033', () => {
  const p = { ...defaultPremises('lucro_presumido'), annualRevenue: 1_000_000 };
  const r = simulate('lucro_presumido', p);
  assert.equal(r.rows.length, 8);
  assert.equal(r.rows[0]!.delta, 0);
  assert.equal(r.rows[1]!.oldTaxes, 76083.33); // 2027: ICMS o ano todo + PIS/Cofins em jan e fev
  assert.equal(r.rows[1]!.newTaxes, 52500); // 10 de 12 meses de (1 - 0,4) * 10,5%
  assert.equal(r.rows[2]!.oldTaxes, 70000); // 2028: só ICMS
  assert.equal(r.focus.year, 2033);
  assert.equal(r.rows[7]!.oldTaxes, 0);
  // 2033: (1 - 0,4) * 29,2% * 1 mi = 175.200
  assert.equal(r.rows[7]!.newTaxes, 175200);
  // Cesta básica (alíquota zero) com créditos: imposto novo não fica negativo
  const z = simulate('lucro_presumido', { ...p, mix: { integral: 0, reducao_60: 0, reducao_30: 0, zero: 1 } });
  assert.equal(z.rows[7]!.newTaxes, 0);
});

t('Simples: crédito na nota bate com a tabela publicada (5 anexos x 5 faixas)', () => {
  // Fonte independente: paggo.com.br/blog/credito-ibs-cbs-simples-nacional (% da venda no teto de cada faixa, 2027)
  const publicado: Record<Anexo, number[]> = {
    I: [0.62, 0.88, 1.17, 1.46, 1.84],
    II: [0.63, 0.86, 1.13, 1.39, 1.73],
    III: [0.94, 1.47, 1.83, 2.33, 2.93],
    IV: [0.97, 1.69, 2.03, 2.71, 4.36],
    V: [2.66, 2.87, 3.29, 3.74, 3.65],
  };
  const teto = [180e3, 360e3, 720e3, 1.8e6, 3.6e6];
  for (const [anexo, linha] of Object.entries(publicado) as [Anexo, number[]][]) {
    linha.forEach((esperado, i) => {
      const d = aliquotaSimples(anexo, teto[i]!);
      assert.equal(d.faixa, i + 1);
      const calc = d.efetiva * parcelaIbsCbs(d, 2027) * 100;
      assert.ok(Math.abs(calc - esperado) <= 0.0051, `Anexo ${anexo} ${i + 1}ª faixa: ${calc.toFixed(4)} x ${esperado}`);
    });
  }
});

t('Simples: ICMS vira IBS aos poucos dentro do DAS (Res. CGSN 196)', () => {
  const d = aliquotaSimples('I', 180_000);
  const pct = (y: number) => Math.round(parcelaIbsCbs(d, y) * 10000) / 100;
  assert.deepEqual([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033].map(pct), [0, 15.5, 15.5, 18.9, 22.3, 25.7, 29.1, 49.5]);
  // Exemplo publicado: comércio, 4ª faixa, efetiva 8,45%, compra de R$ 100 mil
  const e = aliquotaSimples('I', 1_000_000);
  assert.equal(Math.round(e.efetiva * 1e4) / 1e4, 0.0845);
  assert.ok(Math.abs(100_000 * e.efetiva * parcelaIbsCbs(e, 2027) - 1309.76) < 0.02);
  assert.ok(Math.abs(100_000 * e.efetiva * parcelaIbsCbs(e, 2033) - 4140.5) < 0.02);
});

t('simulador Simples: por fora, só a parcela de CBS/IBS do ano sai do DAS', () => {
  const p = { ...defaultPremises('simples_nacional'), annualRevenue: 1_000_000, b2bShare: 0.6 };
  const r = simulate('simples_nacional', p);
  assert.ok(r.simples);
  assert.equal(r.baseline, 84500);
  assert.ok(r.simples.inside.rows.every((x) => x.total === 84500));
  const out = (y: number) => r.simples!.outside.rows.find((x) => x.year === y)!;
  assert.equal(out(2026).total, 84500);
  // 2028: 84.500 * (1 - 15,5%) + (1 - 0,4) * 10,5% * 1 mi
  assert.equal(out(2028).oldTaxes, 71402.5);
  assert.equal(out(2028).newTaxes, 63000);
  assert.equal(r.focus.year, 2028);
  assert.equal(r.focus.delta, 49902.5);
  // 2027: 2 meses de DAS cheio + 10 meses por fora
  assert.ok(Math.abs(out(2027).total - (84500 * (2 / 12) + 134402.5 * (10 / 12))) < 0.02);
  // 2033: sai também o ICMS
  assert.equal(out(2033).oldTaxes, 43095);
  assert.equal(out(2033).newTaxes, 175200);
  assert.equal(r.simples.outside.creditNow, 63000);
  assert.equal(r.simples.inside.creditNow, 7858.5);
  assert.match(r.headline, /Vale estudar/);
  assert.match(simulate('simples_nacional', { ...p, b2bShare: 0.05 }).headline, /Vende pouco/);
  // Alíquota informada pelo escritório tem prioridade; MEI não gera crédito
  assert.equal(simulate('simples_nacional', { ...p, dasManual: 0.1 }).baseline, 100000);
  assert.equal(simulate('mei', p).simples!.inside.creditNow, 0);
});

t('próxima janela de escolha do Simples', () => {
  assert.match(proximaJanela(new Date('2026-12-23T12:00:00Z')).texto, /março de 2027, com efeito em julho de 2027/);
  assert.match(proximaJanela(new Date('2027-03-31T12:00:00Z')).texto, /março de 2027/);
  assert.match(proximaJanela(new Date('2027-04-01T12:00:00Z')).texto, /setembro de 2027, com efeito em janeiro de 2028/);
  assert.match(proximaJanela(new Date('2027-10-01T12:00:00Z')).texto, /março de 2028/);
});

t('premissas salvas inválidas caem no padrão', () => {
  const m = mergePremises('lucro_real', { annualRevenue: 500 }, { annualRevenue: -3, cbsRate: 0.2, mix: { zero: 7 }, anexo: 'X', dasManual: 9, dasRate: 0.08 });
  assert.equal(m.anexo, 'I');
  assert.equal(m.dasManual, null);
  assert.equal(m.annualRevenue, 500);
  assert.equal(m.cbsRate, 0.2);
  assert.equal(m.mix.zero, 0);
  assert.equal(annualizeFactor('2026-12-01', '2026-12-15'), 12);
  assert.ok(Math.abs(annualizeFactor('2026-01-01', '2026-06-30') - 365 / 181) < 1e-9);
});

t('fornecedores: crédito perdido com Simples e MEI', () => {
  const p = defaultPremises('lucro_real');
  const a = analyzeSuppliers([
    { cnpj: '1', name: 'Normal', crt: '3', purchases: 1000 },
    { cnpj: '2', name: 'Simples', crt: '1', purchases: 1000 },
    { cnpj: '3', name: 'MEI', crt: '4', purchases: 1000 },
  ], p, 2);
  assert.equal(a.rows[0]!.regime, 'mei');
  assert.equal(a.rows.find((r) => r.regime === 'normal')!.lostCredit, 0);
  assert.equal(a.rows.find((r) => r.regime === 'simples')!.lostCredit, Math.round(2000 * (0.105 - typicalSimplesCredit()) * 100) / 100);
  assert.ok(Math.abs(typicalSimplesCredit() - 0.0131) < 0.0001);
  assert.equal(a.totals.purchases, 6000);
});

t('demo de fornecedores gera notas de entrada com CRT', () => {
  const files = buildSupplierFiles('61439027000170');
  const res = runAudit(files.map((f) => ({ name: f.name, content: f.xml })), '61439027000170', rules, checks);
  assert.equal(res.failedFiles, 0);
  assert.ok(res.rows.every((r) => r.direction === 'entrada'));
  assert.ok(new Set(res.rows.map((r) => r.emitter_crt)).size >= 3);
});

t('reauditoria sem XML: regra nova muda o resultado só de quem casa', () => {
  const res = runAudit(demo.map((f) => ({ name: f.name, content: f.xml })), DEMO_CNPJ, rules, checks);
  const stored: StoredItem[] = res.rows.map((r, i) => ({ id: `i${i}`, client_id: 'c1', doc_type: r.doc_type, item_code: r.item_code, description: r.description, ncm: r.ncm, nbs: r.nbs, cfop: r.cfop, total_value: r.total_value, found_cst: r.found_cst, found_cclasstrib: r.found_cclasstrib, suggested_cclasstrib: r.suggested_cclasstrib, rule_id: r.rule_id, severity: r.severity, check_codes: r.check_codes }));
  assert.equal(revalidate(stored, rules, checks).length, 0, 'mesmas regras → nada muda');
  const mel = { ...rules.find((r) => r.ncm_prefix === '0409')!, expected_cclasstrib: '000001' };
  const changes = revalidate(stored, rules.map((r) => (r.ncm_prefix === '0409' ? mel : r)), checks);
  assert.ok(changes.length > 0);
  assert.ok(changes.every((c) => stored.find((s) => s.id === c.id)!.ncm?.startsWith('0409')));
  const sum = summarizeChanges(changes).get('c1')!;
  assert.ok(sum.better > 0);
});

// ---------------------------------------------------------------------------
// Alíquota do mês (nota do Simples: pCBSSN e pIBSSN)
// ---------------------------------------------------------------------------
t('alíquota da nota bate com exemplos publicados', () => {
  // Escola Superior ESN: 12 meses de R$ 1,2 milhão, Anexo I
  const a = aliquotaDaNota('I', 1_200_000);
  assert.deepEqual([a.faixa, a.pCBSSN, a.pIBSSN], [4, 1.3529, 0.015]);
  // Fiscoplan: efetiva de 8,45% gera R$ 1.309,76 em R$ 100 mil
  assert.ok(Math.abs(aliquotaDaNota('I', 1_000_000).total - 1.30976) < 0.0001);
  assert.equal(aliquotaDaNota('I', 4_000_000).pIBSSN, null, 'na 6ª faixa o IBS sai do DAS');
  const teto = aliquotaDaNota('III', 3_600_000);
  assert.ok(teto.tetoIss);
  assert.equal(teto.pCBSSN, 2.9023, 'ISS no teto de 5%: (efetiva − 5%) × 23,20%');
  assert.deepEqual([janela('2027-03')[0], janela('2027-03')[11]], ['2026-02', '2027-01']);
});

t('extrato do PGDAS: lê meses, atividade, folha e indústria', () => {
  const meses = Array.from({ length: 12 }, (_, i) => `${String(((10 + i) % 12) + 1).padStart(2, '0')}/${i < 2 ? 2025 : 2026} 100.000,00`).join(' ');
  const texto = `Extrato do Simples Nacional\nCNPJ Matriz: 11.222.333/0001-81\nNome empresarial: METALURGICA AURORA LTDA\nData de abertura no CNPJ: 10/05/2014\nPeríodo de Apuração (PA): 11/2026\nReceita Bruta do PA (RPA) - Competência 90.000,00 0,00 90.000,00\nReceita bruta acumulada nos doze meses anteriores ao PA\n1.200.000,00 0,00 1.200.000,00\n(RBT12)\n2.2) Receitas Brutas Anteriores (R$)\n2.2.1) Mercado Interno\n${meses}\n2.2.2) Mercado Externo\n${meses.replace(/100\.000,00/g, '0,00')}\n2.3) Folha de Salários Anteriores (R$)\nNenhuma\n2.4) Fator r\nValor do Débito por Tributo para a Atividade (R$):\nVenda de mercadorias industrializadas pelo contribuinte, exceto para o exterior - Sem substituição tributária\nReceita Bruta Informada: R$ 90.000,00`;
  const e = lerExtrato(texto);
  assert.deepEqual([e.nome, e.cnpj, e.pa, e.rbt12Impresso, e.industria], ['METALURGICA AURORA LTDA', '11222333000181', '2026-11', 1_200_000, true]);
  assert.equal(Object.keys(e.receitas).length, 13);
  const r = calcular(clienteDoExtrato(e), '2027-03');
  assert.equal(r.linhas[0]!.aliquota.anexo, 'I', 'indústria vai para o Anexo I em 2027');
  assert.ok(r.previa && r.receita.valor === 1_190_000);
  assert.throws(() => lerExtrato('um texto qualquer'), /não parece/);
});

t('link do cliente: ida e volta, e código adulterado não abre', () => {
  const r = calcular(clienteDaLista(lerLista('Padaria Central; comércio; 1.200.000,00').linhas[0]!), '2027-03');
  const p = paginaDoResultado(r, '2027-03', { nome: 'São José Contábil', cor: '#0F766E', zap: '41999998888' });
  assert.deepEqual(decodificar(codificar(p)), p);
  assert.equal(decodificar('A'.repeat(40)), null);
});

t('mensagem usa "do" ou "da" conforme o nome do escritório', () => {
  const r = calcular(clienteDaLista(lerLista('Alfaiataria Lima; comércio; 860.000,00').linhas[0]!), '2027-03');
  const oi = (nome: string) => mensagemDoCliente(r, '2027-03', nome, 'https://exemplo.com').split('\n')[0];
  assert.equal(oi('Escritório da Ana'), 'Olá! Aqui é do Escritório da Ana.');
  assert.equal(oi('Contabilidade do Paulo'), 'Olá! Aqui é da Contabilidade do Paulo.');
  assert.equal(oi('Hubert Contadores'), 'Olá! Aqui é da Hubert Contadores.');
  assert.equal(oi(''), 'Olá!');
  const zap = (officeName: string) => buildWhatsappMessage({ officeName, companyName: 'X', findings: [], portalUrl: 'u' });
  assert.match(zap('Escritório Lima'), /Aqui é do \*Escritório Lima\*/);
  assert.match(zap('Esk Contábil'), /Aqui é da \*Esk Contábil\*/);
});

console.log(`\n${passed} testes passaram.`);
