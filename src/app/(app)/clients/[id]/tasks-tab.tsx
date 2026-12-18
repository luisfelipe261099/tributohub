'use client';
import { CalendarDays, CheckSquare, Plus, Square, Trash2, UserRound } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { addTask, deleteTask, setAssignee, toggleTask } from '../actions';

export interface TaskRow {
  id: string;
  title: string;
  assigned_to: string | null;
  due_date: string | null;
  done: boolean;
}
export interface MemberOption {
  id: string;
  label: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const br = (d: string) => d.split('-').reverse().join('/');

export function TasksTab({
  clientId,
  assignedTo,
  tasks,
  members,
}: {
  clientId: string;
  assignedTo: string | null;
  tasks: TaskRow[];
  members: MemberOption[];
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState('');
  const [who, setWho] = useState('');
  const [due, setDue] = useState('');
  const name = (id: string | null) => members.find((m) => m.id === id)?.label ?? 'Sem responsável';
  const run = (fn: () => Promise<void>, ok?: string) =>
    start(async () => {
      try {
        await fn();
        if (ok) toast(ok, 'ok');
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    });

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <aside className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <UserRound className="h-4 w-4 text-[var(--brand)]" /> Responsável pelo cliente
        </h3>
        <select
          aria-label="Responsável pelo cliente"
          value={assignedTo ?? ''}
          disabled={pending}
          onChange={(e) => run(() => setAssignee(clientId, e.target.value || null), 'Responsável atualizado')}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">Sem responsável</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <p className="text-xs leading-relaxed text-slate-500">No painel, cada pessoa pode filtrar &ldquo;Meus clientes&rdquo;. Convide a equipe em Configurações → Equipe.</p>
      </aside>

      <section className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            run(async () => {
              await addTask(clientId, title, who || null, due || null);
              setTitle('');
              setDue('');
            }, 'Tarefa criada');
          }}
          className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:flex-row"
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Ex.: Pedir ao suporte do ERP para corrigir o NCM das sacolas"
            aria-label="Nova tarefa"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Responsável da tarefa" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="">Quem faz?</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <input type="date" value={due} min={today()} onChange={(e) => setDue(e.target.value)} aria-label="Prazo" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <Button type="submit" disabled={pending || !title.trim()}>
            <Plus className="h-4 w-4" /> Adicionar
          </Button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          {tasks.length === 0 && <p className="p-6 text-center text-sm text-slate-500">Nenhuma tarefa para este cliente ainda.</p>}
          <ul className="divide-y divide-slate-100">
            {[...open, ...done].map((t) => {
              const late = !t.done && t.due_date && t.due_date < today();
              return (
                <li key={t.id} className="flex items-start gap-3 px-4 py-3">
                  <button
                    onClick={() => run(() => toggleTask(t.id, !t.done))}
                    disabled={pending}
                    aria-label={t.done ? 'Reabrir tarefa' : 'Concluir tarefa'}
                    className="mt-0.5 cursor-pointer text-slate-400 hover:text-[var(--brand)]"
                  >
                    {t.done ? <CheckSquare className="h-5 w-5 text-emerald-600" /> : <Square className="h-5 w-5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${t.done ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{t.title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>{name(t.assigned_to)}</span>
                      {t.due_date && (
                        <span className={`inline-flex items-center gap-1 ${late ? 'font-medium text-red-600' : ''}`}>
                          <CalendarDays className="h-3 w-3" /> {br(t.due_date)}
                          {late && ' · atrasada'}
                        </span>
                      )}
                    </p>
                  </div>
                  <button onClick={() => run(() => deleteTask(t.id))} disabled={pending} aria-label="Excluir tarefa" className="cursor-pointer text-slate-300 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
