import { NextResponse } from 'next/server';
import { buildDeParaCsv, type ProductFinding } from '@/lib/fiscal/output/outputs';
import { createClient } from '@/lib/supabase/server';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const onlyIssues = new URL(req.url).searchParams.get('todos') !== '1';
  const supabase = await createClient();
  const { data: client } = await supabase.from('clients').select('company_name').eq('id', id).single();
  if (!client) return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 });

  let q = supabase.from('client_product_findings').select('*').eq('client_id', id).order('total_value', { ascending: false });
  if (onlyIssues) q = q.neq('severity', 'ok').eq('fixed', false);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const slug = client.company_name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return new NextResponse(buildDeParaCsv((data ?? []) as ProductFinding[]), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="de-para-${slug}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
