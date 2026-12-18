'use server';
import { revalidatePath } from 'next/cache';
import { processUpload } from '@/lib/audit-service';
import { buildDemoFiles, buildSupplierFiles, DEMO_CNPJ } from '@/lib/demo';
import { getContext } from '@/lib/session';

const enc = new TextEncoder();
const MERCADO_CNPJ = '61439027000170';

/** Cria dois clientes de exemplo com notas fictícias, para testar a plataforma sem dados reais. */
export async function loadDemoClients() {
  const { supabase, office, user } = await getContext();
  const demos = [
    {
      cnpj: DEMO_CNPJ,
      company_name: 'Padaria Central LTDA (exemplo)',
      tax_regime: 'simples_nacional',
      files: buildDemoFiles({ cnpj: DEMO_CNPJ, seed: 7, b2bRate: 0.55 }),
    },
    {
      cnpj: MERCADO_CNPJ,
      company_name: 'Mercado Bom Preço LTDA (exemplo)',
      tax_regime: 'lucro_presumido',
      files: [...buildDemoFiles({ cnpj: MERCADO_CNPJ, seed: 31, fixRate: 0.85, b2bRate: 0.25, notes: 30 }), ...buildSupplierFiles(MERCADO_CNPJ)],
    },
  ];
  let created = 0;
  for (const d of demos) {
    const { data: existing } = await supabase.from('clients').select('id').eq('cnpj', d.cnpj).maybeSingle();
    if (existing) continue;
    const { data: client, error } = await supabase
      .from('clients')
      .insert({ office_id: office.id, cnpj: d.cnpj, company_name: d.company_name, tax_regime: d.tax_regime })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    await processUpload({
      supabase,
      officeId: office.id,
      userId: user.id,
      threshold: Number(office.b2b_threshold_percent),
      clientId: client.id,
      // remove os arquivos de teste de erro (evento/corrompido) para o exemplo ficar limpo
      files: d.files.filter((f) => !f.name.startsWith('arquivo-corrompido')).map((f) => ({ name: f.name, bytes: enc.encode(f.xml) })),
    });
    created++;
  }
  revalidatePath('/', 'layout');
  return created;
}
