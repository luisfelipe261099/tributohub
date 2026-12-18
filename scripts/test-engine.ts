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
import { simulate, defaultPremises, mergePremises, analyzeSuppliers, annualizeFactor, ratesForYear } from '../src/lib/fiscal/simulate';
import { revalidate, summarizeChanges, type StoredItem } from '../src/lib/fiscal/audit/reaudit';
import { buildSupplierFiles } from '../src/lib/demo';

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

t('simulador regime normal: 2026 = base, PIS/Cofins somem em 2027, ICMS some em 2033', () => {
  const p = { ...defaultPremises('lucro_presumido'), annualRevenue: 1_000_000 };
  const r = simulate('lucro_presumido', p);
  assert.equal(r.rows.length, 8);
  assert.equal(r.rows[0]!.delta, 0);
  assert.equal(r.rows[1]!.oldTaxes, 70000); // só ICMS
  assert.equal(r.rows[7]!.oldTaxes, 0);
  // 2033: (1 - 0,4) * 29,2% * 1 mi = 175.200
  assert.equal(r.rows[7]!.newTaxes, 175200);
  // Cesta básica (alíquota zero) com créditos: imposto novo não fica negativo
  const z = simulate('lucro_presumido', { ...p, mix: { integral: 0, reducao_60: 0, reducao_30: 0, zero: 1 } });
  assert.equal(z.rows[7]!.newTaxes, 0);
});

t('simulador Simples: compara ficar dentro x recolher por fora', () => {
  const p = { ...defaultPremises('simples_nacional'), annualRevenue: 1_000_000, b2bShare: 0.6 };
  const r = simulate('simples_nacional', p);
  assert.ok(r.simples);
  assert.equal(r.simples.inside.rows[7]!.total, 80000);
  assert.ok(r.simples.outside.creditToBuyers2033 > r.simples.inside.creditToBuyers2033);
  assert.ok(r.simples.recommendation.length > 20);
  const low = simulate('simples_nacional', { ...p, b2bShare: 0.05 });
  assert.match(low.simples!.recommendation, /Simples/);
});

t('premissas salvas inválidas caem no padrão', () => {
  const m = mergePremises('lucro_real', { annualRevenue: 500 }, { annualRevenue: -3, cbsRate: 0.2, mix: { zero: 7 } });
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
  assert.equal(a.rows.find((r) => r.regime === 'simples')!.lostCredit, Math.round(2000 * (0.292 - 0.04) * 100) / 100);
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

console.log(`\n${passed} testes passaram.`);
