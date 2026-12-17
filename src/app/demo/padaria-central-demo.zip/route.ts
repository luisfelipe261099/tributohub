import { buildDemoZip } from '@/lib/demo';

export const dynamic = 'force-static';

/** .zip de demonstração gerado no build (CNPJ 12.345.678/0001-95, Simples Nacional). */
export function GET() {
  const zip = buildDemoZip();
  return new Response(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer, {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="padaria-central-demo.zip"' },
  });
}
