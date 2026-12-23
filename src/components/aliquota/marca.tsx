import type { CSSProperties, ReactNode } from 'react';
import { corDeTexto, textoSobre } from '@/lib/aliquota/escritorio';
import { pct } from '@/lib/aliquota/carteira';

function misturar(hex: string, peso: number): string {
  const c = [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * peso));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Variáveis de cor da marca. O marcador é a cor do escritório como caneta marca-texto. */
export function estiloMarca(cor: string): CSSProperties {
  const clara = textoSobre(cor) !== '#FFFFFF';
  return { '--marca': cor, '--sobre': textoSobre(cor), '--marca-texto': corDeTexto(cor), '--marcador': misturar(cor, clara ? 0.55 : 0.24) } as CSSProperties;
}

export function sigla(nome: string): string {
  if (nome === 'TributoHub') return 'TH';
  const p = nome.split(/\s+/).filter((w) => w.length > 2 || /^[A-Z0-9&]{2}$/.test(w));
  if (!p.length) return nome.slice(0, 2).toUpperCase() || 'TH';
  if (p.length === 1) return p[0]!.slice(0, 2).toUpperCase();
  return (p[0]![0]! + p[1]![0]!).toUpperCase();
}

export function Topo({ nome, linha, children }: { nome: string; linha?: string; children?: ReactNode }) {
  return (
    <header className="topo">
      <div className="miolo">
        <div className="marca">
          <span className="marca-sigla" aria-hidden="true">{nome ? sigla(nome) : 'TH'}</span>
          <div>
            <p className="marca-nome">{nome || 'TributoHub'}</p>
            {linha && <p className="miudo" style={{ lineHeight: 1.25 }}>{linha}</p>}
          </div>
        </div>
        {children}
      </div>
    </header>
  );
}

/** O número da nota, marcado com a cor do escritório. */
export function Numero({ valor, risca, casas = 4, fora = 'Fora do DAS' }: { valor: number | null; risca?: boolean; casas?: number; fora?: string }) {
  if (valor === null) return <span className="numero sai">{fora}</span>;
  return <span className={`numero${risca ? ' risca' : ''}`}>{pct(valor, casas)}%</span>;
}
