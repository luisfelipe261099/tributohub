import 'server-only';
import { headers } from 'next/headers';

/** Endereço público do site, do jeito que o visitante abriu (para links e imagens de prévia). */
export async function origemDoSite(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto')?.split(',')[0] ?? (/^(localhost|127\.)/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
}
