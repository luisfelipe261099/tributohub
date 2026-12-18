/** XMLs fictícios de demonstração (Padaria Central LTDA) — NF-e, NFC-e, NFS-e, evento e um arquivo corrompido. */
import { zipSync, strToU8 } from 'fflate';

function cnpjDv(base12: string): string {
  const calc = (s: string, w: number[]) => {
    const r = s.split('').reduce((a, d, i) => a + Number(d) * w[i]!, 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(base12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(base12 + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return base12 + d1 + d2;
}

export const DEMO_CNPJ = cnpjDv('123456780001');
const BUYERS_PJ = ['334027710001', '291109450001', '519083320001', '087741290001'].map(cnpjDv);
const CPFS = ['52998224725', '11144477735'];

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

interface Prod {
  code: string;
  name: string;
  ncm: string;
  cfop: string;
  price: number;
  cst: string | null;
  cClassTrib: string | null;
}
const PRODUCTS: Prod[] = [
  { code: 'PAO01', name: 'Pao frances kg', ncm: '19059090', cfop: '5101', price: 18.9, cst: '000', cClassTrib: '000001' },
  { code: 'CAF01', name: 'Cafe torrado e moido 500g', ncm: '09012100', cfop: '5102', price: 24.5, cst: '200', cClassTrib: '200003' },
  { code: 'LEI01', name: 'Leite UHT integral 1L', ncm: '04012010', cfop: '5102', price: 5.79, cst: '200', cClassTrib: '200003' },
  { code: 'FAR01', name: 'Farinha de trigo especial 5kg', ncm: '11010010', cfop: '5102', price: 27.9, cst: '200', cClassTrib: '200003' },
  { code: 'REF01', name: 'Refrigerante cola 2L', ncm: '22021000', cfop: '5405', price: 9.5, cst: null, cClassTrib: null },
  { code: 'KIT01', name: 'Kit coffee break corporativo', ncm: '21069090', cfop: '5101', price: 320, cst: '000', cClassTrib: '000001' },
  { code: 'MEL01', name: 'Mel silvestre 500g', ncm: '04090000', cfop: '5102', price: 32, cst: '000', cClassTrib: '000001' },
  { code: 'SAC01', name: 'Sacola personalizada', ncm: '3923210', cfop: '5102', price: 0.5, cst: '000', cClassTrib: '000001' },
  { code: 'BOL01', name: 'Bolo de cenoura', ncm: '19059090', cfop: '5101', price: 45, cst: '410', cClassTrib: '200003' },
];

function ibscbs(p: Prod, v: number): string {
  if (!p.cClassTrib) return '';
  const zero = p.cClassTrib.startsWith('200');
  const pCbs = zero ? 0 : 0.9;
  const pIbs = zero ? 0 : 0.1;
  return `<IBSCBS><CST>${p.cst}</CST><cClassTrib>${p.cClassTrib}</cClassTrib><gIBSCBS><vBC>${v.toFixed(2)}</vBC><gIBSUF><pIBSUF>${pIbs.toFixed(4)}</pIBSUF><vIBSUF>${((v * pIbs) / 100).toFixed(2)}</vIBSUF></gIBSUF><gIBSMun><pIBSMun>0.0000</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun><vIBS>${((v * pIbs) / 100).toFixed(2)}</vIBS><gCBS><pCBS>${pCbs.toFixed(4)}</pCBS><vCBS>${((v * pCbs) / 100).toFixed(2)}</vCBS></gCBS></gIBSCBS></IBSCBS>`;
}

function nfe(n: number, mod: '55' | '65', dest: { cnpj?: string; cpf?: string } | null, prods: Prod[], day: number, emitter = DEMO_CNPJ, emitterName = 'PADARIA CENTRAL LTDA', crt = '1') {
  const cNF = String(10000000 + n).slice(-8);
  const key43 = `4126${'12'}${emitter}${mod}001${String(n).padStart(9, '0')}1${cNF}`;
  const dv = (() => {
    let w = 2, s = 0;
    for (let i = key43.length - 1; i >= 0; i--) { s += Number(key43[i]) * w; w = w === 9 ? 2 : w + 1; }
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  })();
  const key = key43 + dv;
  const dets = prods
    .map((p, i) => {
      const q = Math.max(1, Math.round(rnd() * 40));
      const v = Math.round(q * p.price * 100) / 100;
      return `<det nItem="${i + 1}"><prod><cProd>${p.code}</cProd><cEAN>SEM GTIN</cEAN><xProd>${p.name}</xProd><NCM>${p.ncm}</NCM><CFOP>${p.cfop}</CFOP><uCom>UN</uCom><qCom>${q}.0000</qCom><vUnCom>${p.price.toFixed(2)}</vUnCom><vProd>${v.toFixed(2)}</vProd></prod><imposto><ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS>${ibscbs(p, v)}</imposto></det>`;
    })
    .join('');
  const destXml = dest
    ? `<dest>${dest.cnpj ? `<CNPJ>${dest.cnpj}</CNPJ><xNome>CLIENTE PJ</xNome><indIEDest>1</indIEDest>` : `<CPF>${dest.cpf}</CPF><xNome>CONSUMIDOR</xNome><indIEDest>9</indIEDest>`}</dest>`
    : '';
  return {
    name: `${key}-procNFe.xml`,
    xml: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${key}" versao="4.00"><ide><cUF>41</cUF><cNF>${cNF}</cNF><natOp>VENDA</natOp><mod>${mod}</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>2026-12-${String(day).padStart(2, '0')}T10:00:00-03:00</dhEmi><tpNF>1</tpNF><indFinal>${dest?.cnpj ? 0 : 1}</indFinal></ide><emit><CNPJ>${emitter}</CNPJ><xNome>${emitterName}</xNome><CRT>${crt}</CRT></emit>${destXml}${dets}</infNFe></NFe></nfeProc>`,
  };
}

const FIXED: Record<string, Partial<Prod>> = {
  PAO01: { cst: '200', cClassTrib: '200003' },
  REF01: { cst: '000', cClassTrib: '000001' },
  MEL01: { cst: '200', cClassTrib: '200034' },
  SAC01: { ncm: '39232190' },
  BOL01: { cst: '000', cClassTrib: '000001', ncm: '19052090' },
};

export interface DemoOptions {
  cnpj?: string;
  seed?: number;
  /** probabilidade de um produto problemático sair correto */
  fixRate?: number;
  /** probabilidade de a nota ser para PJ */
  b2bRate?: number;
  notes?: number;
}

export function buildDemoFiles(opts: DemoOptions = {}): { name: string; xml: string }[] {
  const files: { name: string; xml: string }[] = [];
  const emitter = opts.cnpj ?? DEMO_CNPJ;
  seed = opts.seed ?? 7;
  const fixRate = opts.fixRate ?? 0;
  const b2b = opts.b2bRate ?? 0.55;
  const fix = (p: Prod): Prod => (FIXED[p.code] && rnd() < fixRate ? { ...p, ...FIXED[p.code] } : p);
  for (let n = 1; n <= (opts.notes ?? 40); n++) {
    const r = rnd();
    const pick = (k: number) => [...PRODUCTS].sort(() => rnd() - 0.5).slice(0, k).map(fix);
    if (r < b2b) files.push(nfe(n, '55', { cnpj: BUYERS_PJ[n % BUYERS_PJ.length] }, pick(3), 1 + (n % 15), emitter));
    else if (r < b2b + (1 - b2b) / 2) files.push(nfe(n, '55', { cpf: CPFS[n % 2] }, pick(2), 1 + (n % 15), emitter));
    else files.push(nfe(n, '65', null, pick(2), 1 + (n % 15), emitter));
  }
  files.push({
    name: 'evento-cancelamento.xml',
    xml: '<?xml version="1.0" encoding="UTF-8"?><procEventoNFe versao="1.00"><evento><infEvento><tpEvento>110111</tpEvento></infEvento></evento></procEventoNFe>',
  });
  files.push({ name: 'arquivo-corrompido.xml', xml: '<nfeProc><NFe><infNFe Id="NFe123"><ide></nfeProc>' });
  files.push({
    name: 'nfse-buffet.xml',
    xml: `<?xml version="1.0" encoding="UTF-8"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infNFSe Id="NFS41069020${DEMO_CNPJ}000000000000123"><nNFSe>123</nNFSe><dhProc>2026-12-10T09:00:00-03:00</dhProc><DPS versao="1.00"><infDPS Id="DPS410690221234567800019500900000000000000123"><dhEmi>2026-12-10T09:00:00-03:00</dhEmi><nDPS>123</nDPS><prest><CNPJ>${DEMO_CNPJ}</CNPJ></prest><toma><CNPJ>${BUYERS_PJ[0]}</CNPJ><xNome>CLINICA VITA</xNome></toma><serv><cServ><cTribNac>170901</cTribNac><xDescServ>Servico de buffet para evento corporativo</xDescServ><cNBS>101051000</cNBS></cServ></serv><valores><vServPrest><vServ>4800.00</vServ></vServPrest></valores><IBSCBS><finNFSe>0</finNFSe><indFinal>0</indFinal><cIndOp>100301</cIndOp><valores><trib><gIBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib></gIBSCBS></trib></valores></IBSCBS></infDPS></DPS></infNFSe></NFSe>`,
  });
  return files;
}

export { cnpjDv };

/** Fornecedores fictícios: notas de ENTRADA para o cliente (compras), com regimes diferentes. */
const SUPPLIERS = [
  { cnpj: cnpjDv('458123670001'), name: 'DISTRIBUIDORA SOL NASCENTE LTDA', crt: '3' },
  { cnpj: cnpjDv('302215890001'), name: 'LATICINIOS SERRA VERDE ME', crt: '1' },
  { cnpj: cnpjDv('671104420001'), name: 'EMBALAGENS RAPIDAS ME', crt: '1' },
  { cnpj: cnpjDv('219987650001'), name: 'JOAO HORTIFRUTI MEI', crt: '4' },
  { cnpj: cnpjDv('550032180001'), name: 'ATACADAO CURITIBA S.A.', crt: '3' },
];

export function buildSupplierFiles(buyerCnpj: string, notes = 18, startSeed = 99): { name: string; xml: string }[] {
  seed = startSeed;
  const out: { name: string; xml: string }[] = [];
  for (let n = 1; n <= notes; n++) {
    const sup = SUPPLIERS[n % SUPPLIERS.length]!;
    const prods = [...PRODUCTS]
      .sort(() => rnd() - 0.5)
      .slice(0, 2)
      .map((p) => ({ ...p, cfop: '5102', price: p.price * 1.2 }));
    out.push(nfe(500 + n, '55', { cnpj: buyerCnpj }, prods, 1 + (n % 15), sup.cnpj, sup.name, sup.crt));
  }
  return out;
}

export function buildDemoZip(opts: DemoOptions = {}): Uint8Array {
  const files = buildDemoFiles(opts);
  return zipSync(Object.fromEntries(files.map((f) => [`xmls/${f.name}`, strToU8(f.xml)])));
}
