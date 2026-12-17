'use client';
import { Printer } from 'lucide-react';
export function PrintButton({ color }: { color: string }) {
  return (
    <button onClick={() => window.print()} className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm" style={{ backgroundColor: color }}>
      <Printer className="h-4 w-4" /> Baixar PDF (Salvar como PDF)
    </button>
  );
}
