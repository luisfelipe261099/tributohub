'use client';
import { useState } from 'react';
import { CHEIA, mesExtenso, nomeMes } from '@/lib/aliquota/calculo';
import { pct, reais } from '@/lib/aliquota/carteira';
import type { PaginaCredito as Dados } from '@/lib/aliquota/codigo';
import { ATIVIDADES } from '@/lib/aliquota/extrato';
import { rotuloCurto } from '@/lib/aliquota/mensagem';
import { artigo } from '@/lib/artigo';
import { formatCnpj, whatsappLink } from '@/lib/format';
import { estiloMarca, Numero, Topo } from './marca';

const centavos = (n: number) => Math.round(n * 100) / 100;

export function PaginaCredito({ dados, link, via }: { dados: Dados; link: string; via: 'emite' | 'compra' }) {
  const [aba, setAba] = useState<'emite' | 'compra'>(via);
  const [copiado, setCopiado] = useState<string | null>(null);
  const { empresa, escritorio, mes, porFora } = dados;
  const cnpj = dados.cnpj.length === 14 ? (/^\d+$/.test(dados.cnpj) ? formatCnpj(dados.cnpj) : dados.cnpj) : '';
  const varias = dados.linhas.length > 1 && !porFora;
  const wa = whatsappLink(dados.zap, `Olá! Sou da ${empresa} e tenho uma dúvida sobre a alíquota de CBS e IBS de ${mesExtenso(mes)}.`);

  async function copiar(texto: string, qual: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(qual);
      setTimeout(() => setCopiado((c) => (c === qual ? null : c)), 2500);
    } catch {
      window.prompt('Copie:', texto);
    }
  }
  const Copiar = ({ texto, qual, children }: { texto: string; qual: string; children: string }) => (
    <button type="button" className="elo" onClick={() => copiar(texto, qual)}>{copiado === qual ? 'Copiado' : children}</button>
  );

  const l0 = dados.linhas[0]!;
  const textoNota = varias
    ? `Crédito de CBS e IBS do Simples Nacional em ${mesExtenso(mes)}: ${dados.linhas.map((l) => `${rotuloCurto(l.codigo).toLowerCase()} ${pct(l.cbs + (l.ibs ?? 0))}%`).join(', ')}. Confira em ${link}`
    : `Crédito de CBS e IBS do Simples Nacional em ${mesExtenso(mes)}: ${pct(l0.cbs + (l0.ibs ?? 0))}% do valor (CBS ${pct(l0.cbs)}%${l0.ibs === null ? '' : ` e IBS ${pct(l0.ibs)}%`}). Confira em ${link}`;
  const recado = `Oi! A contabilidade passou a alíquota de CBS e IBS das notas de ${mesExtenso(mes)} da ${empresa}. Precisa entrar no cadastro fiscal do sistema de notas: ${link}`;

  return (
    <div style={estiloMarca(dados.cor)}>
      <Topo nome={escritorio || 'Seu contador'} linha="Contabilidade desta empresa">
        {wa && <a className="elo" href={wa} target="_blank" rel="noreferrer">Falar no WhatsApp</a>}
      </Topo>
      <main className="miolo" style={{ maxWidth: '46rem', paddingBlock: '2.25rem 3.5rem' }}>
        <h1 className="titulo" style={{ fontSize: 'clamp(1.9rem, 7.4vw, 2.9rem)' }}>{empresa}</h1>
        <p className="miudo" style={{ marginTop: '0.5rem' }}>
          {cnpj && <>CNPJ {cnpj}. </>}
          {porFora ? 'Do Simples Nacional, com CBS e IBS recolhidos por fora.' : 'Optante pelo Simples Nacional.'}
        </p>

        <div className="vias" role="tablist" aria-label="Para quem é o número">
          <button type="button" role="tab" id="t-emite" aria-selected={aba === 'emite'} aria-controls="p-emite" className="via" onClick={() => setAba('emite')}><small>1ª via</small>Vou emitir a nota</button>
          <button type="button" role="tab" id="t-compra" aria-selected={aba === 'compra'} aria-controls="p-compra" className="via amarela" onClick={() => setAba('compra')}><small>2ª via</small>Comprei desta empresa</button>
        </div>

        {aba === 'emite' ? (
          <div className="painel" role="tabpanel" id="p-emite" aria-labelledby="t-emite">
            <div className="bloco">
              <h2 className="subtitulo" style={{ fontSize: '1.4rem' }}>{porFora ? `Nas notas de ${mesExtenso(mes)}, a alíquota é a cheia` : `Nas notas de ${mesExtenso(mes)}, use ${varias ? 'estes números' : 'estes dois números'}`}</h2>
              {dados.previa && <p className="aviso atencao" style={{ marginTop: '0.7rem' }}>Prévia. O número final depende de um mês de receita que ainda vai fechar. Confirme com {escritorio || 'o seu contador'} antes de emitir.</p>}
            </div>
            {porFora ? (
              <div className="nota-l">
                <div className="campo"><span className="campo-n">CBS</span><Numero valor={CHEIA.cbs} casas={1} risca /></div>
                <div className="campo"><span className="campo-n">IBS</span><Numero valor={CHEIA.ibs} casas={1} risca /></div>
              </div>
            ) : (
              dados.linhas.map((l) => (
                <div key={l.codigo}>
                  {varias && <div className="nota-l uma"><div className="campo" style={{ paddingBottom: '0.45rem' }}><strong>{ATIVIDADES[l.codigo].nome}</strong></div></div>}
                  <div className="nota-l" style={varias ? { borderTop: '1px solid var(--tinta)', borderBottom: '1px solid var(--tinta)' } : undefined}>
                    <div className="campo"><span className="campo-n">CBS do Simples, campo pCBSSN</span><Numero valor={l.cbs} risca /><br /><Copiar texto={pct(l.cbs)} qual={`c${l.codigo}`}>Copiar CBS</Copiar></div>
                    <div className="campo"><span className="campo-n">IBS do Simples, campo pIBSSN</span><Numero valor={l.ibs} risca />{l.ibs !== null && <><br /><Copiar texto={pct(l.ibs)} qual={`i${l.codigo}`}>Copiar IBS</Copiar></>}</div>
                  </div>
                </div>
              ))
            )}
            {porFora ? (
              <div className="bloco"><p>CBS de 10,4% e IBS de 0,1% valem em 2027 e 2028 para item sem redução. Produto da cesta básica, saúde, educação e outros têm alíquota menor: o sistema de notas usa a classificação de cada item.</p></div>
            ) : (
              <div className="bloco">
                <h3 style={{ fontWeight: 620 }}>Como colocar no sistema</h3>
                <ol className="passos">
                  <li>Abra o cadastro fiscal do sistema que emite as notas.</li>
                  <li>Procure o crédito do Simples de CBS e IBS, ou os campos pCBSSN e pIBSSN.</li>
                  <li>Coloque os números acima e salve. Em {nomeMes(`2027-${String((Number(mes.slice(5)) % 12) + 1).padStart(2, '0')}`)} eles mudam de novo.</li>
                </ol>
                <p className="aviso atencao" style={{ marginTop: '1rem' }}>O erro mais comum é colocar a alíquota inteira do DAS no lugar destes números. A nota passa, mas o crédito sai errado.</p>
                <div className="acoes"><a className="bt zap" href={`https://wa.me/?text=${encodeURIComponent(recado)}`} target="_blank" rel="noreferrer">Mandar para quem cuida do sistema</a></div>
              </div>
            )}
            {!porFora && (
              <div className="bloco">
                <h3 style={{ fontWeight: 620 }}>Texto para as informações complementares da nota</h3>
                <p className="miudo">Opcional. Ajuda quem compra a conferir o crédito.</p>
                <p className="trecho">{textoNota}</p>
                <Copiar texto={textoNota} qual="texto">Copiar texto</Copiar>
              </div>
            )}
          </div>
        ) : (
          <div className="painel amarelo" role="tabpanel" id="p-compra" aria-labelledby="t-compra">
            <Comprador dados={dados} />
          </div>
        )}

        <p className="miudo" style={{ marginTop: '1.5rem' }}>
          {escritorio ? `Página feita ${artigo(escritorio, 'pela', 'pelo')} ${escritorio} com TributoHub.` : 'Página feita com TributoHub.'} O valor que vale é o da nota e o do PGDAS-D.
        </p>
      </main>
      <section className="faixa">
        <div className="miolo" style={{ maxWidth: '46rem', paddingBlock: '1.75rem' }}>
          <h2 style={{ fontWeight: 620, fontSize: '1.15rem' }}>Você é contador?</h2>
          <p className="miudo" style={{ marginTop: '0.2rem' }}>Faça a página de cada cliente seu, com a sua marca. É grátis e sai em um minuto.</p>
          <div className="acoes" style={{ marginTop: '0.9rem' }}><a className="bt baixo" href="/aliquota">Fazer a dos meus clientes</a></div>
        </div>
      </section>
    </div>
  );
}

function Comprador({ dados }: { dados: Dados }) {
  const { empresa, porFora, mes } = dados;
  const [texto, setTexto] = useState('10.000,00');
  const [qual, setQual] = useState(0);
  const l = dados.linhas[Math.min(qual, dados.linhas.length - 1)]!;
  const valor = Number(texto.replace(/\./g, '').replace(',', '.')) || 0;
  const pc = porFora ? CHEIA.cbs : l.cbs;
  const pi = porFora ? CHEIA.ibs : l.ibs;
  const cbs = centavos((valor * pc) / 100);
  const ibs = centavos((valor * (pi ?? 0)) / 100);

  function digitar(v: string) {
    const d = v.replace(/\D/g, '').slice(0, 12);
    setTexto(d ? (Number(d) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
  }

  return (
    <>
      <div className="bloco">
        <h2 className="subtitulo" style={{ fontSize: '1.4rem' }}>
          {porFora ? `Comprando da ${empresa}, sua empresa aproveita o crédito cheio` : `Comprando da ${empresa} em ${mesExtenso(mes)}, sua empresa aproveita ${dados.linhas.length > 1 ? 'uma parte' : `${pct(pc + (pi ?? 0))}%`} como crédito`}
        </h2>
        {dados.previa && <p className="aviso atencao" style={{ marginTop: '0.7rem' }}>Prévia: o número final sai antes do início do mês.</p>}
      </div>
      <div className="bloco">
        {dados.linhas.length > 1 && !porFora && (
          <div style={{ marginBottom: '1.1rem' }}>
            <label className="rotulo" htmlFor="o-que">O que você comprou</label>
            <select id="o-que" className="escolha" value={qual} onChange={(e) => setQual(Number(e.target.value))}>
              {dados.linhas.map((x, i) => <option key={x.codigo} value={i}>{ATIVIDADES[x.codigo].nome}</option>)}
            </select>
          </div>
        )}
        <label className="campo-n" htmlFor="v-compra">{porFora ? 'Preço sem CBS e IBS' : 'Valor da compra'}</label>
        <div className="valor"><span>R$</span><input id="v-compra" type="text" inputMode="numeric" value={texto} onChange={(e) => digitar(e.target.value)} /></div>
      </div>
      <div className="nota-l">
        <div className="campo"><span className="campo-n">Crédito para a sua empresa</span><span className="numero risca" style={{ fontSize: 'clamp(1.5rem, 6.6vw, 2.2rem)' }}>{reais(centavos(cbs + ibs), 2)}</span></div>
        <div className="campo"><span className="campo-n">Composição</span><span className="campo-v" style={{ fontVariantNumeric: 'tabular-nums' }}>CBS {reais(cbs, 2)}<br />{pi === null ? 'IBS pago fora do DAS' : `IBS ${reais(ibs, 2)}`}</span></div>
      </div>
      <div className="bloco">
        <p>{porFora ? 'A nota mostra CBS e IBS separados do preço, pela alíquota de cada item. Item com redução dá crédito menor.' : 'O crédito é o valor de CBS e IBS que a empresa paga dentro do Simples e informa na nota.'} Vale para quem apura CBS e IBS no regime regular, como empresas do Lucro Real e do Presumido.</p>
      </div>
    </>
  );
}
