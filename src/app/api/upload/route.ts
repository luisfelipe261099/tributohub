import { NextResponse } from 'next/server';
import { processUpload } from '@/lib/audit-service';
import { LIMITS } from '@/lib/fiscal/ingest/unzip';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });

  const { data: office } = await supabase.from('offices').select('id, b2b_threshold_percent, plan_status').single();
  if (!office) return NextResponse.json({ error: 'Escritório não encontrado' }, { status: 403 });
  if (office.plan_status === 'canceled') return NextResponse.json({ error: 'Plano cancelado. Fale com o suporte.' }, { status: 402 });

  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > LIMITS.maxUploadBytes) return NextResponse.json({ error: 'Envio maior que 50 MB. Divida o .zip.' }, { status: 413 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Envio inválido' }, { status: 400 });
  }
  const clientId = String(form.get('clientId') ?? '');
  const blobs = form.getAll('files').filter((f): f is File => f instanceof File);
  if (!/^[0-9a-f-]{36}$/.test(clientId) || blobs.length === 0)
    return NextResponse.json({ error: 'Escolha o cliente e ao menos um arquivo' }, { status: 400 });

  const files = await Promise.all(blobs.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  try {
    const result = await processUpload({
      supabase,
      officeId: office.id,
      userId: user.id,
      threshold: Number(office.b2b_threshold_percent),
      clientId,
      files,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
