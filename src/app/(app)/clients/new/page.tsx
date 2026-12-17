import { NewClientForm } from './form';
export default function NewClientPage() {
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Novo Cliente</h1>
        <p className="mt-1 text-sm text-slate-500">Cadastre a empresa e, em seguida, envie o .zip de XMLs para gerar o diagnóstico.</p>
      </div>
      <NewClientForm />
    </div>
  );
}
