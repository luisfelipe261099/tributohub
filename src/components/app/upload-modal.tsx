'use client';
import { AlertTriangle, CheckCircle2, FileArchive, UploadCloud, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { formatCnpj } from '@/lib/format';

export interface ClientOption {
  id: string;
  name: string;
  cnpj: string;
}

interface UploadResult {
  batchId: string;
  totalFiles: number;
  parsedFiles: number;
  failedFiles: number;
  ignoredFiles: number;
  totalItems: number;
  totalIssues: number;
  criticalIssues: number;
  b2bOpportunity: boolean;
  healthScore: number | null;
  semaphore: string;
  fileErrors: { file: string; error: string }[];
  ms: number;
}

export function UploadModal({
  open,
  onClose,
  clients,
  defaultClientId,
}: {
  open: boolean;
  onClose: () => void;
  clients: ClientOption[];
  defaultClientId?: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [clientId, setClientId] = useState(defaultClientId ?? clients[0]?.id ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [state, setState] = useState<'idle' | 'processing' | 'done' | 'error'>('idle');
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState('');

  // Reseta só quando o modal abre (não quando a lista de clientes muda após router.refresh())
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setClientId(defaultClientId ?? clients[0]?.id ?? '');
      setFiles([]);
      setState('idle');
      setResult(null);
      setError('');
    }
    wasOpen.current = open;
  }, [open, defaultClientId, clients]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const ok = [...list].filter((f) => /\.(zip|xml|csv)$/i.test(f.name));
    setFiles((prev) => [...prev, ...ok]);
  };

  const submit = async () => {
    if (!clientId || files.length === 0) return;
    setState('processing');
    const fd = new FormData();
    fd.set('clientId', clientId);
    files.forEach((f) => fd.append('files', f));
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Falha no processamento');
      setResult(json);
      setState('done');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setState('error');
    }
  };

  const totalSize = files.reduce((a, f) => a + f.size, 0);

  return (
    <Modal open={open} onClose={state === 'processing' ? () => {} : onClose} title="Novo Upload de XML (.zip)" className="max-w-lg">
      <div className="space-y-4 p-6">
        {clients.length === 0 ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm text-slate-600">Cadastre um cliente antes de enviar os XMLs.</p>
            <Link href="/clients/new" onClick={onClose} className={buttonClass('brand')}>
              Cadastrar cliente
            </Link>
          </div>
        ) : state === 'processing' ? (
          <div className="space-y-3 py-8 text-center">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200" style={{ borderTopColor: 'var(--brand)' }} />
            <p className="text-sm font-semibold text-slate-900">Auditando XMLs e validando cClassTrib…</p>
            <p className="text-xs text-slate-500">Cruzando vendas B2B e regras de transição 2027</p>
          </div>
        ) : state === 'done' && result ? (
          <div className="space-y-4 py-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900">
                Lote processado em {Math.max(0.1, result.ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}s
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {result.parsedFiles} nota(s) lida(s) · {result.totalItems} itens · {result.criticalIssues} crítico(s) ·{' '}
                {result.totalIssues - result.criticalIssues} de atenção
                {result.b2bOpportunity && ' · 1 oportunidade Simples Híbrido detectada'}
              </p>
              {(result.failedFiles > 0 || result.ignoredFiles > 0) && (
                <p className="mt-1 text-xs text-slate-500">
                  {result.ignoredFiles} ignorado(s) (eventos/outros) · {result.failedFiles} com erro
                </p>
              )}
            </div>
            {result.fileErrors.length > 0 && (
              <ul className="max-h-28 overflow-auto rounded-lg border border-amber-200 bg-amber-50 p-3 text-left text-xs text-amber-800">
                {result.fileErrors.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    <span className="font-mono">{e.file}</span>: {e.error}
                  </li>
                ))}
              </ul>
            )}
            <Button
              className="w-full"
              onClick={() => {
                onClose();
                router.push(`/clients/${clientId}`);
                router.refresh();
              }}
            >
              Abrir Diagnóstico Agora
            </Button>
          </div>
        ) : (
          <>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Cliente</label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-slate-300 focus:outline-none"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {formatCnpj(c.cnpj)}
                  </option>
                ))}
              </select>
            </div>
            <div
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                addFiles(e.dataTransfer.files);
              }}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition ${drag ? 'border-[var(--brand)] bg-slate-50' : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'}`}
            >
              <UploadCloud className="mx-auto mb-3 h-10 w-10 text-slate-400" />
              <p className="text-sm font-semibold text-slate-900">Arraste o .zip de NF-e/NFS-e aqui</p>
              <p className="mt-1 text-xs text-slate-500">ou clique para escolher · .zip, .xml e planilha .csv de produtos (opcional)</p>
              <input ref={inputRef} type="file" multiple accept=".zip,.xml,.csv" className="hidden" onChange={(e) => addFiles(e.target.files)} />
            </div>
            {files.length > 0 && (
              <ul className="max-h-32 space-y-1 overflow-auto text-xs">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <FileArchive className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{f.name}</span>
                    </span>
                    <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="cursor-pointer text-slate-400 hover:text-slate-700">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {state === 'error' && (
              <p className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <a href="/demo/padaria-central-demo.zip" download className="text-xs font-medium text-slate-500 underline hover:text-slate-800">
                Baixar .zip de demonstração
              </a>
              <Button onClick={submit} disabled={!clientId || files.length === 0 || totalSize > 50 * 1024 * 1024}>
                Processar {files.length > 0 && `(${files.length})`}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
