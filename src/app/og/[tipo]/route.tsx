import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { mesExtenso, mesPadrao, nomeMes } from '@/lib/aliquota/calculo';
import { pct } from '@/lib/aliquota/carteira';
import { decodificar } from '@/lib/aliquota/codigo';
import { corValida, limparNome, textoSobre } from '@/lib/aliquota/escritorio';
import { sigla } from '@/components/aliquota/marca';

export const runtime = 'nodejs';

const fonte = (peso: number) => readFile(join(process.cwd(), `src/app/og/fontes/instrument-sans-latin-${peso}-normal.woff`));
let fontes: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 700 }[]> | null = null;
const carregar = () => (fontes ??= Promise.all([400, 600, 700].map(async (w) => ({ name: 'Instrument Sans', data: await fonte(w), weight: w as 400 | 600 | 700 }))));

const TINTA = '#14171f';
const clarear = (hex: string, p: number) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * p).toString(16).padStart(2, '0')).join('')}`;

/** Imagem que aparece na prévia do link no WhatsApp: a nota com a marca do escritório. */
export async function GET(req: Request, { params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const q = new URL(req.url).searchParams;
  let nome = 'TributoHub';
  let cor = corValida(q.get('c'));
  let titulo = `A alíquota de ${nomeMes(mesPadrao())} de cada cliente do Simples`;
  let rotulos: [string, string][] = [['CBS, campo pCBSSN', '1,3529%'], ['IBS, campo pIBSSN', '0,0150%']];
  let rodape = 'Escolha os extratos do PGDAS e envie pelo WhatsApp';

  if (tipo === 'credito') {
    const d = decodificar(q.get('k') ?? '');
    if (!d) return new Response('Não encontrado', { status: 404 });
    nome = d.escritorio || 'TributoHub';
    cor = d.cor;
    titulo = d.empresa;
    const l = d.linhas[0]!;
    rotulos = d.porFora ? [['CBS na nota', '10,4%'], ['IBS na nota', '0,1%']] : [['CBS, campo pCBSSN', `${pct(l.cbs)}%`], ['IBS, campo pIBSSN', l.ibs === null ? 'fora do DAS' : `${pct(l.ibs)}%`]];
    rodape = d.porFora ? 'Crédito cheio para quem compra' : `Notas de ${mesExtenso(d.mes)}${d.previa ? ', prévia' : ''}`;
  } else if (tipo === 'escritorio') {
    nome = limparNome(q.get('n') ?? '') || 'TributoHub';
  } else return new Response('Não encontrado', { status: 404 });

  const claro = textoSobre(cor) !== '#FFFFFF';
  const marcador = clarear(cor, claro ? 0.55 : 0.26);
  const tam = titulo.length > 46 ? 58 : titulo.length > 30 ? 66 : 76;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#e9ecf0', padding: 44, fontFamily: 'Instrument Sans', color: TINTA }}>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, background: '#fff', border: `3px solid ${TINTA}`, borderRadius: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '24px 34px', borderBottom: `2px solid ${TINTA}` }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 68, height: 68, borderRadius: 5, background: cor, color: textoSobre(cor), fontSize: 28, fontWeight: 700 }}>{sigla(nome)}</div>
            <div style={{ display: 'flex', marginLeft: 22, fontSize: nome.length > 34 ? 32 : 38, fontWeight: 600, letterSpacing: '-0.015em' }}>{nome}</div>
          </div>
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', padding: '0 34px', fontSize: tam, lineHeight: 1.04, fontWeight: 700, letterSpacing: '-0.03em' }}>{titulo}</div>
          <div style={{ display: 'flex', borderTop: `2px solid ${TINTA}` }}>
            {rotulos.map(([r, v], i) => (
              <div key={r} style={{ display: 'flex', flexDirection: 'column', width: 320, padding: '16px 34px 22px', borderRight: `2px solid ${TINTA}`, borderLeft: i ? 'none' : 'none' }}>
                <div style={{ display: 'flex', fontSize: 23, color: '#535a68' }}>{r}</div>
                <div style={{ display: 'flex', marginTop: 6 }}>
                  <div style={{ display: 'flex', background: marcador, padding: '2px 12px 4px', marginLeft: -8, fontSize: v.length > 9 ? 36 : 54, fontWeight: 700, letterSpacing: '-0.02em' }}>{v}</div>
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', flex: 1, alignItems: 'center', padding: '14px 30px', fontSize: 27, lineHeight: 1.25, color: '#535a68' }}>{rodape}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: await carregar(), headers: { 'cache-control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800' } },
  );
}
