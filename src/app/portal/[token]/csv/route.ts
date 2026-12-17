import { NextResponse } from 'next/server';
import { buildDeParaCsv, type ProductFinding } from '@/lib/fiscal/output/outputs';
import { createClient } from '@/lib/supabase/server';

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{32,128}$/i.test(token)) return new NextResponse('Não encontrado', { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('portal_csv_rows', { p_token: token });
  if (error || !data || (data as unknown[]).length === 0) return new NextResponse('Planilha indisponível', { status: 404 });
  return new NextResponse(buildDeParaCsv(data as ProductFinding[]), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="planilha-de-correcao.csv"',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
