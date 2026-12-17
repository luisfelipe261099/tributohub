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

console.log(`\n${passed} testes passaram.`);
