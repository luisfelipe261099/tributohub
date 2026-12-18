import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { buildDiagnostic, guessCompanyCnpj } from '@/lib/fiscal/diagnostic';
import { runAudit } from '@/lib/fiscal/engine';
import { collectXmlFiles } from '@/lib/fiscal/ingest/unzip';
import { parseFiscalXml } from '@/lib/fiscal/xml/parse';
import type { AuditCheck, TaxRule } from '@/lib/fiscal/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // limite de corpo das funções da Vercel é ~4,5 MB
const MAX_XMLS = 600;

// Limite simples por IP (por instância): 8 diagnósticos a cada 10 minutos
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 8;
}

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (limited(ip)) return NextResponse.json({ error: 'Muitos diagnósticos seguidos. Aguarde alguns minutos.' }, { status: 429 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES)
    return NextResponse.json({ error: 'No diagnóstico grátis o limite é 4 MB. Envie um .zip menor (ex.: 1 mês de notas).' }, { status: 413 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Envio inválido' }, { status: 400 });
  }
  const blobs = form.getAll('files').filter((f): f is File => f instanceof File);
  if (!blobs.length) return NextResponse.json({ error: 'Escolha um .zip ou XMLs' }, { status: 400 });
  const files = await Promise.all(blobs.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  const { xmls } = collectXmlFiles(files);
  if (!xmls.length) return NextResponse.json({ error: 'Não encontramos XML de NF-e ou NFS-e nesse envio.' }, { status: 400 });
  const batch = xmls.slice(0, MAX_XMLS);

  // Sempre como anônimo: só regras globais
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [{ data: rules, error: rErr }, { data: checks, error: kErr }] = await Promise.all([
    supabase.from('tax_rules').select('id, office_id, code_type, ncm_prefix, expected_cclasstrib, rate_type, description, also_selective_tax').is('office_id', null).eq('active', true),
    supabase.from('audit_checks').select('code, severity, title, technical_msg, simple_msg').eq('active', true),
  ]);
  if (rErr || kErr) return NextResponse.json({ error: 'Serviço indisponível. Tente de novo em instantes.' }, { status: 503 });

  const emitters = batch.map((x) => {
    const r = parseFiscalXml(x.content);
    return r.ok ? r.doc.emitterCnpj : null;
  });
  const cnpj = guessCompanyCnpj(emitters);
  const result = runAudit(batch, cnpj ?? '00000000000000', (rules ?? []) as TaxRule[], (checks ?? []) as AuditCheck[]);
  const summary = buildDiagnostic(result, batch.length, cnpj);
  return NextResponse.json({ ...summary, truncated: xmls.length > MAX_XMLS });
}
