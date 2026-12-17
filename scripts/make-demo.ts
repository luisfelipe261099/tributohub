/**
 * Gera .zip de demonstração.
 *   npx tsx scripts/make-demo.ts                         -> public/demo/padaria-central-demo.zip
 *   npx tsx scripts/make-demo.ts <base12> <fix> <b2b> <saida.zip>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildDemoFiles, buildDemoZip, cnpjDv, DEMO_CNPJ } from '../src/lib/demo';

export { buildDemoFiles, DEMO_CNPJ };

if (process.argv[1]?.endsWith('make-demo.ts') && process.argv[2]) {
  const [base, fixRate, b2bRate, out] = process.argv.slice(2);
  writeFileSync(out!, buildDemoZip({ cnpj: cnpjDv(base!), fixRate: Number(fixRate), b2bRate: Number(b2bRate), seed: Number(base!.slice(0, 6)) || 7 }));
  console.log(cnpjDv(base!));
} else if (process.argv[1]?.endsWith('make-demo.ts')) {
  mkdirSync('public/demo', { recursive: true });
  writeFileSync('public/demo/padaria-central-demo.zip', buildDemoZip());
  console.log(`Demo -> public/demo/padaria-central-demo.zip (CNPJ ${DEMO_CNPJ})`);
}
