'use client';
/* eslint-disable @next/next/no-img-element */
import { Check } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';
import { OfficeMark } from '@/components/office-mark';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { Office } from '@/lib/session';
import { saveBranding, type SettingsState } from './actions';

const PRESETS = [
  { name: 'Índigo SaaS', hex: '#4F46E5' },
  { name: 'Azul Executivo', hex: '#2563EB' },
  { name: 'Verde Esmeralda', hex: '#059669' },
  { name: 'Ardósia Escuro', hex: '#0F172A' },
  { name: 'Vinho Corporativo', hex: '#9F1239' },
];
const input = 'w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300';

export function SettingsForm({ office }: { office: Office }) {
  const toast = useToast();
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveBranding, undefined);
  const [name, setName] = useState(office.name);
  const [whatsapp, setWhatsapp] = useState(office.whatsapp ?? '');
  const [color, setColor] = useState(office.primary_color.toUpperCase());
  const [logoPreview, setLogoPreview] = useState<string | null>(office.logo_url);
  const [removeLogo, setRemoveLogo] = useState(false);

  useEffect(() => {
    if (state?.ok) toast(state.ok);
    if (state?.error) toast(state.error, 'error');
  }, [state, toast]);

  const validColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : office.primary_color;

  return (
    <form action={action} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Nome do Escritório</label>
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">WhatsApp de Contato (Atendimento ao Cliente)</label>
          <input name="whatsapp" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(41) 99999-0000" className={input} />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Logo (PNG, JPG, WEBP ou SVG até 1 MB)</label>
          <div className="flex items-center gap-3">
            <OfficeMark name={name || 'Escritório'} logoUrl={removeLogo ? null : logoPreview} color={validColor} size={44} />
            <input
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setLogoPreview(URL.createObjectURL(f));
                  setRemoveLogo(false);
                }
              }}
              className="text-xs file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-slate-200 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
            {logoPreview && !removeLogo && (
              <button type="button" onClick={() => setRemoveLogo(true)} className="cursor-pointer text-xs text-slate-500 underline">
                remover
              </button>
            )}
            <input type="hidden" name="remove_logo" value={removeLogo ? '1' : '0'} />
          </div>
        </div>
        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-700">Cor Primária da Marca</label>
          <div className="flex flex-wrap gap-2.5">
            {PRESETS.map((p) => {
              const selected = validColor.toUpperCase() === p.hex;
              return (
                <button
                  type="button"
                  key={p.hex}
                  onClick={() => setColor(p.hex)}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${selected ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: p.hex }} />
                  {p.name}
                  {selected && <Check className="h-3.5 w-3.5" />}
                </button>
              );
            })}
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs">
              <input type="color" value={validColor} onChange={(e) => setColor(e.target.value.toUpperCase())} className="h-5 w-6 cursor-pointer border-0 p-0" />
              <input name="primary_color" value={color} onChange={(e) => setColor(e.target.value)} className="w-20 font-mono outline-none" />
            </label>
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Limite para alerta do Radar B2B (% do faturamento para PJ)</label>
          <input name="b2b_threshold_percent" type="number" min={0} max={100} step={1} defaultValue={Number(office.b2b_threshold_percent)} className={`${input} w-32`} />
        </div>
        <div id="retorno" className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Valor médio da consultoria de transição (R$)</label>
            <input name="consulting_fee" type="number" min={0} step={50} defaultValue={Number(office.consulting_fee)} className={`${input} w-40`} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Minutos para conferir 1 produto à mão</label>
            <input name="minutes_per_product" type="number" min={0} max={240} step={1} defaultValue={Number(office.minutes_per_product)} className={`${input} w-32`} />
          </div>
          <p className="text-xs text-slate-500 sm:col-span-2">Usados no painel &ldquo;Seu retorno com a plataforma&rdquo; do Dashboard.</p>
        </div>
        <div className="pt-2">
          <Button disabled={pending} style={{ backgroundColor: validColor }}>
            {pending ? 'Salvando…' : 'Salvar Identidade Visual'}
          </Button>
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-100/80 p-6">
        <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Preview ao Vivo</p>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="h-1.5 w-full" style={{ backgroundColor: validColor }} />
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <div className="flex items-center gap-2.5">
              <OfficeMark name={name || 'Escritório'} logoUrl={removeLogo ? null : logoPreview} color={validColor} />
              <div>
                <p className="text-xs font-bold text-slate-900">{name || 'Seu escritório'}</p>
                <p className="text-[10px] text-slate-500">Portal do Cliente · WhatsApp {whatsapp || '—'}</p>
              </div>
            </div>
            <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">3 pendências</span>
          </div>
          <div className="flex items-center justify-between gap-3 p-4">
            <p className="text-xs text-slate-600">
              Cabeçalho do <strong>PDF White-Label</strong> e do <strong>Portal Semáforo</strong> usam esta identidade.
            </p>
            <span className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-white" style={{ backgroundColor: validColor }}>
              Baixar CSV
            </span>
          </div>
        </div>
      </div>
    </form>
  );
}
