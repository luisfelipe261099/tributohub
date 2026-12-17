import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-4xl font-bold text-slate-300">404</p>
      <p className="font-semibold text-slate-900">Página não encontrada</p>
      <p className="max-w-sm text-sm text-slate-500">Se você recebeu um link do portal, ele pode ter sido trocado pelo seu escritório. Peça um link novo.</p>
      <Link href="/" className="text-sm font-medium text-slate-700 underline">Voltar</Link>
    </div>
  );
}
