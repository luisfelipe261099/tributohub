import { XMLParser } from 'fast-xml-parser';
import type { ParsedDocument, ParsedItem, ParseResult, RecipientType } from '../types';

/**
 * Parser de NF-e/NFC-e (modelo 55/65, layout 4.00 + NT 2025.002-RTC)
 * e NFS-e do Padrão Nacional (com grupo IBSCBS da NT 003 do CGNFS-e).
 *
 * Decisões:
 *  - parseTagValue=false: NCM, CNPJ e cClassTrib ficam como string (zeros à esquerda preservados).
 *  - removeNSPrefix: aceita XML com ou sem namespace prefixado.
 *  - Busca tolerante: se o caminho exato mudar entre versões de layout,
 *    procuramos a tag pelo nome dentro do item (findDeep).
 */

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => name === 'det',
  processEntities: true,
});

type Node = Record<string, unknown>;

const isObj = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number') return String(v);
  if (isObj(v) && '#text' in v) return text(v['#text']);
  return null;
}

function num(v: unknown): number {
  const t = text(v);
  if (!t) return 0;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const digits = (v: string | null) => (v ? v.replace(/\D/g, '') : null) || null;

/** Busca em profundidade a primeira ocorrência de uma tag (limite de profundidade). */
export function findDeep(node: unknown, key: string, depth = 8): unknown {
  if (depth < 0 || node === null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findDeep(n, key, depth - 1);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  const obj = node as Node;
  if (key in obj) return obj[key];
  for (const k of Object.keys(obj)) {
    if (k.startsWith('@_')) continue;
    const r = findDeep(obj[k], key, depth - 1);
    if (r !== undefined) return r;
  }
  return undefined;
}

function recipient(dest: unknown): { doc: string | null; type: RecipientType } {
  if (!isObj(dest)) return { doc: null, type: 'NAO_IDENTIFICADO' };
  const cnpj = digits(text(dest.CNPJ));
  if (cnpj) return { doc: cnpj, type: 'PJ' };
  const cpf = digits(text(dest.CPF));
  if (cpf) return { doc: cpf, type: 'PF' };
  if (text(dest.idEstrangeiro) !== null || 'idEstrangeiro' in dest || 'NIF' in dest)
    return { doc: text(dest.idEstrangeiro) ?? text(dest.NIF), type: 'EXTERIOR' };
  return { doc: null, type: 'NAO_IDENTIFICADO' };
}

function readIbsCbs(group: unknown): ParsedItem['ibscbs'] {
  if (!isObj(group)) return null;
  return {
    cst: digits(text(group.CST)),
    cClassTrib: digits(text(group.cClassTrib)),
  };
}

function parseNFe(root: Node): ParseResult {
  const nfe = (isObj(root.nfeProc) ? (root.nfeProc as Node).NFe : root.NFe) as unknown;
  const inf = isObj(nfe) ? (nfe as Node).infNFe : undefined;
  if (!isObj(inf)) return { ok: false, error: 'Estrutura NF-e sem infNFe' };

  const ide = isObj(inf.ide) ? inf.ide : {};
  const emit = isObj(inf.emit) ? inf.emit : {};
  const id = text(inf['@_Id']) ?? '';
  const key = digits(id) ?? '';
  if (key.length !== 44) return { ok: false, error: 'Chave de acesso inválida' };

  const mod = text(ide.mod);
  const dhEmi = text(ide.dhEmi) ?? text(ide.dEmi);
  const rec = recipient(inf.dest);
  const indFinal = text(ide.indFinal);

  const dets = Array.isArray(inf.det) ? inf.det : [];
  const items: ParsedItem[] = dets.filter(isObj).map((det, i) => {
    const prod = isObj(det.prod) ? det.prod : {};
    const imposto = isObj(det.imposto) ? det.imposto : {};
    const vProd = num(prod.vProd);
    const vDesc = num(prod.vDesc);
    return {
      itemNumber: Number(text(det['@_nItem'])) || i + 1,
      itemCode: text(prod.cProd),
      description: text(prod.xProd),
      ncm: digits(text(prod.NCM)),
      nbs: null,
      cfop: digits(text(prod.CFOP)),
      totalValue: Math.round((vProd - vDesc) * 100) / 100,
      ibscbs: readIbsCbs(imposto.IBSCBS ?? findDeep(imposto, 'IBSCBS', 3)),
    };
  });

  const doc: ParsedDocument = {
    docType: mod === '65' ? 'NFCE' : 'NFE',
    key,
    issueDate: dhEmi ? dhEmi.slice(0, 10) : null,
    emitterCnpj: digits(text(emit.CNPJ)) ?? digits(text(emit.CPF)),
    emitterCrt: text(emit.CRT),
    emitterName: text(emit.xNome),
    recipientDoc: rec.doc,
    recipientType: mod === '65' && rec.type === 'NAO_IDENTIFICADO' ? 'PF' : rec.type,
    finalConsumer: indFinal === null ? null : indFinal === '1',
    items,
  };
  return { ok: true, doc };
}

function parseNFSe(root: Node): ParseResult {
  const nfse = root.NFSe as unknown;
  const inf = isObj(nfse) ? (nfse as Node).infNFSe : undefined;
  if (!isObj(inf)) return { ok: false, error: 'Estrutura NFS-e sem infNFSe' };

  const infDPS = findDeep(inf, 'infDPS', 3);
  if (!isObj(infDPS)) return { ok: false, error: 'NFS-e sem DPS' };

  const id = text(inf['@_Id']) ?? text(infDPS['@_Id']) ?? '';
  const key = id.replace(/^NFS/i, '') || `${text(inf.nNFSe) ?? ''}`;
  const prest = isObj(infDPS.prest) ? infDPS.prest : {};
  const rec = recipient(infDPS.toma);
  const serv = isObj(infDPS.serv) ? infDPS.serv : {};
  const cServ = isObj(serv.cServ) ? serv.cServ : {};
  const valores = isObj(infDPS.valores) ? infDPS.valores : {};
  const vServ = num(findDeep(valores, 'vServ', 3));
  const ibsGroup = infDPS.IBSCBS;
  const tribGroup = isObj(ibsGroup) ? findDeep(ibsGroup, 'gIBSCBS', 4) : undefined;
  const indFinal = isObj(ibsGroup) ? text(ibsGroup.indFinal) : null;

  const item: ParsedItem = {
    itemNumber: 1,
    itemCode: text(cServ.cTribNac),
    description: text(cServ.xDescServ),
    ncm: null,
    nbs: digits(text(cServ.cNBS)),
    cfop: null,
    totalValue: vServ,
    ibscbs: isObj(ibsGroup) ? readIbsCbs(isObj(tribGroup) ? tribGroup : ibsGroup) : null,
  };

  const dh = text(infDPS.dhEmi) ?? text(inf.dhProc);
  return {
    ok: true,
    doc: {
      docType: 'NFSE',
      key: key || `NFSE-${text(prest.CNPJ) ?? ''}-${text(infDPS.nDPS) ?? ''}`,
      issueDate: dh ? dh.slice(0, 10) : null,
      emitterCnpj: digits(text(prest.CNPJ)),
      emitterCrt: null,
      emitterName: text(prest.xNome),
      recipientDoc: rec.doc,
      recipientType: rec.type,
      finalConsumer: indFinal === null ? null : indFinal === '1',
      items: [item],
    },
  };
}

/** Faz o parse de um XML fiscal. Eventos, cancelamentos e outros XMLs são ignorados. */
export function parseFiscalXml(xml: string): ParseResult {
  let root: Node;
  try {
    // Remove BOM e declarações problemáticas
    root = parser.parse(xml.replace(/^\uFEFF/, '')) as Node;
  } catch (e) {
    return { ok: false, error: `XML malformado: ${(e as Error).message.slice(0, 120)}` };
  }
  if (!isObj(root)) return { ok: false, error: 'XML vazio' };
  if ('nfeProc' in root || 'NFe' in root) return parseNFe(root);
  if ('NFSe' in root) return parseNFSe(root);
  if ('procEventoNFe' in root || 'evento' in root || 'retEvento' in root)
    return { ok: false, ignored: true, error: 'Evento (cancelamento/CC-e) ignorado' };
  return { ok: false, ignored: true, error: 'Não é NF-e nem NFS-e (ignorado)' };
}
