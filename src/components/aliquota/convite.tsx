'use client';
/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import { caminhoDoEscritorio, COR_PADRAO, corValida, limparNome } from '@/lib/aliquota/escritorio';
import { estiloMarca, Topo } from './marca';

const CORES = ['#4F46E5', '#1D4ED8', '#0F766E', '#15803D', '#B45309', '#B91C1C', '#7E22CE', '#1F2937'];

export function Convite({ origem }: { origem: string }) {
  const [nome, setNome] = useState('');
  const [pessoa, setPessoa] = useState('');
  const [cor, setCor] = useState(COR_PADRAO);
  const [copiado, setCopiado] = useState<string | null>(null);
  const limpo = limparNome(nome);
  const ok = limpo.length >= 2;
  const caminho = caminhoDoEscritorio(ok ? limpo : 'Seu Escritório', cor);
  const link = `${origem}${caminho}`;
  const mensagem = `Oi${pessoa.trim() ? `, ${pessoa.trim()}` : ''}! Tudo bem?\n\nA partir de 1º de março, a nota de produto de cada cliente do Simples passa a mostrar a alíquota de CBS e IBS do mês. Montei uma página com a marca de vocês que calcula a de todos os clientes a partir dos extratos do PGDAS e já deixa a mensagem pronta para mandar.\n\nÉ grátis e não precisa de cadastro. Dá uma olhada e me diz se ajuda:\n${link}`;

  async function copiar(texto: string, qual: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(qual);
      setTimeout(() => setCopiado(null), 2500);
    } catch {
      window.prompt('Copie:', texto);
    }
  }

  return (
    <div style={estiloMarca(corValida(cor))}>
      <Topo nome="TributoHub" linha="Página para um escritório" />
      <main className="miolo abertura">
        <div className="abertura-grade" style={{ alignItems: 'start' }}>
          <div>
            <h1 className="titulo" style={{ fontSize: 'clamp(2rem, 7.6vw, 3.2rem)' }}>Mande a página já com o nome do escritório</h1>
            <p className="abre">Escreva o nome, escolha a cor e envie. Quem abrir vê a própria marca e pode calcular a carteira na hora.</p>
            <div className="form">
              <div><label className="rotulo" htmlFor="c-nome">Nome do escritório</label><input id="c-nome" type="text" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} autoComplete="off" /></div>
              <div><label className="rotulo" htmlFor="c-pessoa">Primeiro nome da pessoa</label><input id="c-pessoa" type="text" value={pessoa} maxLength={30} onChange={(e) => setPessoa(e.target.value)} autoComplete="off" /></div>
              <div>
                <p className="rotulo">Cor da marca</p>
                <div className="cores">
                  {CORES.map((c) => <button key={c} type="button" className="cor" style={{ background: c }} aria-label={`Cor ${c}`} aria-pressed={cor === c} onClick={() => setCor(c)} />)}
                  <input type="color" className="cor" aria-label="Outra cor" value={cor} onChange={(e) => setCor(e.target.value.toUpperCase())} />
                </div>
              </div>
            </div>
          </div>
          <div>
            <h2 className="so-leitor">Como chega no WhatsApp</h2>
            <div className="balao" style={{ marginInline: 0 }}>
              <span className="cartao">
                <img src={`/og/escritorio?n=${encodeURIComponent(ok ? limpo : 'Seu Escritório')}&c=${corValida(cor).slice(1)}`} alt="" width={1200} height={630} />
                <span>{ok ? limpo : 'Seu Escritório'}: a alíquota de março de cada cliente do Simples</span>
              </span>
              {mensagem}
            </div>
            <div className="acoes">
              <a className="bt zap" aria-disabled={!ok} href={ok ? `https://wa.me/?text=${encodeURIComponent(mensagem)}` : undefined} target="_blank" rel="noreferrer" style={ok ? undefined : { opacity: 0.55 }}>Enviar no WhatsApp</a>
              <button type="button" className="bt" disabled={!ok} onClick={() => copiar(mensagem, 'msg')}>{copiado === 'msg' ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
            </div>
            <p className="barra" style={{ marginTop: '1rem' }}>
              <button type="button" className="elo" disabled={!ok} onClick={() => copiar(link, 'link')}>{copiado === 'link' ? 'Link copiado' : 'Copiar só o link'}</button>
              {ok && <a className="elo" href={caminho} target="_blank" rel="noreferrer">Ver a página</a>}
            </p>
            {!ok && <p className="miudo" style={{ marginTop: '0.6rem' }}>Escreva o nome do escritório para liberar o envio.</p>}
          </div>
        </div>
      </main>
    </div>
  );
}
