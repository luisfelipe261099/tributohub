'use client';
/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from 'react';
import { mesCurto, mesExtenso, nomeMes, somarMeses, SUBLIMITE, type Mes } from '@/lib/aliquota/calculo';
import { calcular, carteiraExemplo, clienteDaLista, clienteDoExtrato, pct, reais, type Cliente, type Resultado } from '@/lib/aliquota/carteira';
import { codificar } from '@/lib/aliquota/codigo';
import { caminhoDoEscritorio, corValida, limparNome } from '@/lib/aliquota/escritorio';
import { ATIVIDADES, ErroLeitura, lerExtrato, type CodigoAtividade } from '@/lib/aliquota/extrato';
import { lerLista } from '@/lib/aliquota/lista';
import { mensagemDoCliente, paginaDoResultado, rotuloCurto } from '@/lib/aliquota/mensagem';
import { artigo } from '@/lib/artigo';
import { Contato } from './contato';
import { estiloMarca, Numero, Topo } from './marca';

export interface Escritorio {
  nome: string;
  cor: string;
  zap: string;
}
interface Guardado {
  clientes: Cliente[];
  enviados: Record<string, true>;
  escritorio?: Escritorio;
}

const CHAVE = 'tributohub:aliquota:1';
const CORES = ['#4F46E5', '#1D4ED8', '#0F766E', '#15803D', '#B45309', '#B91C1C', '#7E22CE', '#1F2937'];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const naLista = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

/** O mesmo cliente em dois extratos: junta os meses e fica com a atividade do mais novo. */
function juntar(atuais: Cliente[], novos: Cliente[]): Cliente[] {
  const out = [...atuais];
  for (const n of novos) {
    const i = out.findIndex((c) => (n.cnpj && c.cnpj ? c.cnpj.slice(0, 8) === n.cnpj.slice(0, 8) : c.nome.toLowerCase() === n.nome.toLowerCase()));
    if (i < 0) {
      out.push(n);
      continue;
    }
    const a = out[i]!;
    if (a.receitas && n.receitas) {
      const novo = (n.pa ?? '') >= (a.pa ?? '') ? n : a;
      const velho = novo === n ? a : n;
      out[i] = { ...novo, id: a.id, porFora: a.porFora, receitas: { ...velho.receitas, ...novo.receitas }, folhas: { ...velho.folhas, ...novo.folhas } };
    } else out[i] = { ...n, id: a.id, porFora: a.porFora };
  }
  return out.sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
}

export function Ferramenta({ inicial, mesInicial, origem }: { inicial: Escritorio; mesInicial: Mes; origem: string }) {
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [esc, setEsc] = useState<Escritorio>(inicial);
  const [editar, setEditar] = useState(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [enviados, setEnviados] = useState<Record<string, true>>({});
  const [mes, setMes] = useState<Mes>(mesInicial);
  const [lendo, setLendo] = useState<{ feitos: number; total: number } | null>(null);
  const [erros, setErros] = useState<{ arquivo: string; motivo: string }[]>([]);
  const [tempo, setTempo] = useState<{ n: number; s: number } | null>(null);
  const [digitar, setDigitar] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);

  // guarda só neste aparelho; se o navegador não deixar, a tela funciona igual
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Guardado | null;
      if (g?.clientes?.length) setClientes(g.clientes);
      if (g?.enviados) setEnviados(g.enviados);
      if (g?.escritorio?.nome && !inicial.nome) setEsc(g.escritorio);
    } catch {}
    setPronto(true);
  }, [inicial.nome]);
  useEffect(() => {
    if (!pronto) return;
    try {
      localStorage.setItem(CHAVE, JSON.stringify({ clientes, enviados, escritorio: esc } satisfies Guardado));
    } catch {}
  }, [pronto, clientes, enviados, esc]);

  const exemplo = clientes.length === 0;
  const resultados = useMemo(() => (exemplo ? carteiraExemplo() : clientes).map((c) => calcular(c, mes)), [exemplo, clientes, mes]);
  const destaque = resultados[0]!;
  const nome = esc.nome;

  const linkDe = (r: Resultado) => `${origem}/credito/${codificar(paginaDoResultado(r, mes, esc))}`;
  const mensagemDe = (r: Resultado) => mensagemDoCliente(r, mes, nome, linkDe(r));

  async function ler(lista: File[]) {
    if (!lista.length) return;
    setErros([]);
    setTempo(null);
    setLendo({ feitos: 0, total: lista.length });
    const t0 = performance.now();
    const ruins: { arquivo: string; motivo: string }[] = [];
    const pdfs: { nome: string; dados: Uint8Array }[] = [];
    try {
      const { carregarPdfJs, textoDoPdf } = await import('@/lib/aliquota/pdf');
      for (const f of lista) {
        const dados = new Uint8Array(await f.arrayBuffer());
        if (/\.zip$/i.test(f.name)) {
          const { unzipSync } = await import('fflate');
          try {
            for (const [n, d] of Object.entries(unzipSync(dados, { filter: (x) => /\.pdf$/i.test(x.name) && !/__MACOSX/.test(x.name) }))) pdfs.push({ nome: n.split('/').pop()!, dados: d });
          } catch {
            ruins.push({ arquivo: f.name, motivo: 'Não consegui abrir este ZIP.' });
          }
        } else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') pdfs.push({ nome: f.name, dados });
        else ruins.push({ arquivo: f.name, motivo: 'Aceito PDF ou ZIP com PDFs.' });
      }
      const pdfjs = pdfs.length ? await carregarPdfJs() : null;
      const novos: Cliente[] = [];
      setLendo({ feitos: 0, total: pdfs.length });
      for (const [i, p] of pdfs.slice(0, 500).entries()) {
        try {
          novos.push(clienteDoExtrato(lerExtrato(await textoDoPdf(pdfjs!, p.dados))));
        } catch (e) {
          ruins.push({ arquivo: p.nome, motivo: e instanceof ErroLeitura ? e.message : 'Não consegui ler este PDF. Se for uma foto ou digitalização, digite os dados.' });
        }
        setLendo({ feitos: i + 1, total: pdfs.length });
      }
      if (novos.length) {
        setClientes((c) => juntar(c, novos));
        setTempo({ n: novos.length, s: (performance.now() - t0) / 1000 });
        requestAnimationFrame(() => document.getElementById('carteira')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    } catch {
      ruins.push({ arquivo: 'Leitor de PDF', motivo: 'Não carregou. Confira a internet e tente de novo.' });
    } finally {
      setErros(ruins);
      setLendo(null);
    }
  }

  async function copiar(texto: string, qual: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(qual);
      setTimeout(() => setCopiado((c) => (c === qual ? null : c)), 2500);
    } catch {
      window.prompt('Copie o texto:', texto);
    }
  }

  const mudar = (id: string, m: Partial<Cliente>) => setClientes((cs) => cs.map((c) => (c.id === id ? { ...c, ...m } : c)));

  function planilha() {
    const n = (v: number | null, casas: number) => (v === null ? '' : pct(v, casas));
    const linhas = [['Empresa', 'CNPJ', 'Mês da nota', 'Atividade', 'cAtivSN', 'Anexo', 'Faixa', 'Receita 12 meses', 'Alíquota efetiva do DAS (%)', 'pCBSSN (%)', 'pIBSSN (%)', 'Crédito total (%)', 'Situação', 'Avisos', 'Página do cliente']];
    for (const r of resultados)
      for (const l of r.linhas)
        linhas.push([r.cliente.nome, r.cliente.cnpj ?? '', mesCurto(mes), l.nome, l.codigo, l.aliquota.anexo, String(l.aliquota.faixa), pct(r.receita.valor, 2), pct(l.aliquota.efetiva, 4), n(l.aliquota.pCBSSN, 4), n(l.aliquota.pIBSSN, 4), pct(l.aliquota.total, 4), r.cliente.porFora ? 'Recolhe por fora' : r.previa ? 'Prévia' : 'Fechada', r.avisos.map((a) => a.texto).join(' '), linkDe(r)]);
    const csv = '\ufeff' + linhas.map((l) => l.map((c) => (/^[=+\-@]/.test(c) ? `'${c}` : c)).map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `aliquotas-${mes}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // resumo em uma frase
  const conta = (f: (r: Resultado) => boolean) => resultados.filter(f).length;
  const partes = [
    [conta((r) => r.cliente.industria), 'muda de anexo em 2027', 'mudam de anexo em 2027'],
    [conta((r) => r.receita.valor > SUBLIMITE), 'passou de R$ 3,6 milhões', 'passaram de R$ 3,6 milhões'],
    [conta((r) => r.avisos.some((a) => a.texto.startsWith('Fator r em'))), 'está perto do limite do fator r', 'estão perto do limite do fator r'],
    [conta((r) => r.avisos.some((a) => a.tipo === 'conferir')), 'pede conferência', 'pedem conferência'],
  ].filter(([n]) => (n as number) > 0).map(([n, um, varios]) => plural(n as number, um as string, varios as string));
  const previas = conta((r) => r.previa && !r.cliente.porFora);
  const faltam = resultados.find((r) => r.previa)?.receita.faltam ?? [];
  const jaEnviados = resultados.filter((r) => enviados[`${r.cliente.id}:${mes}`]).length;

  const botaoLer = (
    <button type="button" className="bt forte" onClick={() => arquivoRef.current?.click()} disabled={Boolean(lendo)}>
      {lendo ? `Lendo ${lendo.feitos} de ${lendo.total}` : exemplo ? 'Escolher extratos do PGDAS' : 'Adicionar extratos'}
    </button>
  );

  return (
    <div style={estiloMarca(corValida(esc.cor))} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void ler([...e.dataTransfer.files]); }}>
      <Topo nome={nome} linha={nome ? 'Alíquota do mês, Simples Nacional' : undefined}>
        <button type="button" className="elo" onClick={() => setEditar((v) => !v)} aria-expanded={editar}>
          {nome ? 'Mudar marca' : 'Pôr meu escritório'}
        </button>
      </Topo>
      {editar && (
        <div className="miolo">
          <form
            className="caixa form dois"
            onSubmit={(e) => {
              e.preventDefault();
              setEditar(false);
            }}
          >
            <div>
              <label className="rotulo" htmlFor="esc-nome">Nome do escritório</label>
              <input id="esc-nome" type="text" value={esc.nome} maxLength={60} onChange={(e) => setEsc({ ...esc, nome: e.target.value })} onBlur={() => setEsc((x) => ({ ...x, nome: limparNome(x.nome) }))} />
            </div>
            <div>
              <label className="rotulo" htmlFor="esc-zap">WhatsApp do escritório</label>
              <input id="esc-zap" type="tel" inputMode="tel" value={esc.zap} maxLength={20} onChange={(e) => setEsc({ ...esc, zap: e.target.value })} placeholder="41 99999-9999" />
            </div>
            <div className="toda">
              <p className="rotulo">Cor da marca</p>
              <div className="cores">
                {CORES.map((c) => (
                  <button key={c} type="button" className="cor" style={{ background: c }} aria-label={`Cor ${c}`} aria-pressed={corValida(esc.cor) === c} onClick={() => setEsc({ ...esc, cor: c })} />
                ))}
                <input type="color" className="cor" aria-label="Outra cor" value={corValida(esc.cor)} onChange={(e) => setEsc({ ...esc, cor: e.target.value.toUpperCase() })} />
              </div>
            </div>
            <div className="toda acoes" style={{ marginTop: 0 }}>
              <button type="submit" className="bt forte baixo">Pronto</button>
              {nome && (
                <button type="button" className="bt baixo" onClick={() => copiar(`${origem}${caminhoDoEscritorio(esc.nome, esc.cor, esc.zap)}`, 'meu-link')}>
                  {copiado === 'meu-link' ? 'Link copiado' : 'Copiar link desta página'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      <main>
        <section className="abertura miolo">
          <div className="abertura-grade">
            <div>
              <h1 className="titulo">
                {nome ? `${nome}: a alíquota de ${nomeMes(mes)} de cada cliente, em um minuto` : `A alíquota de ${nomeMes(mes)} de cada cliente do Simples, em um minuto`}
              </h1>
              <p className="abre">
                A partir de 1º de março de 2027, a nota de produto do Simples mostra a alíquota de CBS e IBS do mês. Escolha os extratos do PGDAS e receba o número de cada cliente, com a mensagem pronta para o WhatsApp.
              </p>
              <div className="acoes">
                {botaoLer}
                <button type="button" className="bt" onClick={() => setDigitar((v) => !v)} aria-expanded={digitar}>Digitar ou colar lista</button>
              </div>
              <input ref={arquivoRef} type="file" hidden aria-label="Extratos do PGDAS em PDF ou ZIP" multiple accept="application/pdf,.pdf,application/zip,.zip" onChange={(e) => { void ler([...(e.target.files ?? [])]); e.target.value = ''; }} />
              {lendo && <div className="lendo" role="progressbar" aria-valuemin={0} aria-valuemax={lendo.total} aria-valuenow={lendo.feitos}><i style={{ width: `${lendo.total ? (lendo.feitos / lendo.total) * 100 : 5}%` }} /></div>}
              <p className="miudo garantia">Os PDFs são lidos no seu aparelho. Receita e folha dos clientes não são enviadas.</p>
              {digitar && <Digitar aoAdicionar={(novos) => { setClientes((c) => juntar(c, novos)); setDigitar(false); setTempo(null); requestAnimationFrame(() => document.getElementById('carteira')?.scrollIntoView({ behavior: 'smooth' })); }} />}
              {erros.length > 0 && (
                <div className="caixa" role="alert">
                  <p className="rotulo">{plural(erros.length, 'arquivo não foi lido', 'arquivos não foram lidos')}</p>
                  {erros.slice(0, 8).map((e, i) => (
                    <p key={i} className="miudo" style={{ overflowWrap: 'anywhere' }}><strong>{e.arquivo}</strong>: {e.motivo}</p>
                  ))}
                </div>
              )}
            </div>
            <NotaDestaque r={destaque} mes={mes} exemplo={exemplo} />
          </div>
        </section>

        <section id="carteira" className="miolo" style={{ scrollMarginTop: '1rem', paddingBottom: '1rem' }}>
          <div className="cabeca">
            <div>
              <h2 className="subtitulo">{exemplo ? 'Veja com uma carteira de exemplo' : `Sua carteira, ${mesExtenso(mes)}`}</h2>
              <p className="miudo" style={{ marginTop: '0.4rem', maxWidth: '44rem' }} aria-live="polite">
                {exemplo
                  ? 'Empresas fictícias. Quando você escolher os extratos, seus clientes aparecem aqui.'
                  : [
                      tempo ? `${plural(tempo.n, 'extrato lido', 'extratos lidos')} em ${pct(Math.max(0.1, tempo.s), 1)} s.` : `${plural(resultados.length, 'cliente', 'clientes')}.`,
                      partes.length ? `${naLista(partes).replace(/^./, (c) => c.toUpperCase())}.` : '',
                      previas ? `${previas === resultados.length ? 'São prévias' : plural(previas, 'é prévia', 'são prévias')}: ${faltam.length > 1 ? 'faltam as receitas' : 'falta a receita'} de ${naLista(faltam.map((m) => nomeMes(m)))}.` : '',
                      jaEnviados ? `${plural(jaEnviados, 'já enviado', 'já enviados')}.` : '',
                    ].filter(Boolean).join(' ')}
              </p>
            </div>
            <div className="barra">
              <label className="seletor">
                Notas de
                <select value={mes} onChange={(e) => setMes(e.target.value)}>
                  {Array.from({ length: 6 }, (_, i) => somarMeses(mesInicial, i)).map((m) => (
                    <option key={m} value={m}>{mesCurto(m)}</option>
                  ))}
                </select>
              </label>
              {!exemplo && <button type="button" className="elo" onClick={planilha}>Baixar planilha</button>}
              {!exemplo && <button type="button" className="elo" onClick={() => { if (window.confirm('Apagar a lista deste aparelho?')) { setClientes([]); setEnviados({}); setTempo(null); } }}>Apagar lista</button>}
            </div>
          </div>
          <div className="folha">
            {resultados.map((r) => (
              <LinhaCliente
                key={r.cliente.id}
                r={r}
                mes={mes}
                aberto={aberto === r.cliente.id}
                alternar={() => setAberto((a) => (a === r.cliente.id ? null : r.cliente.id))}
                link={linkDe(r)}
                mensagem={mensagemDe(r)}
                enviado={Boolean(enviados[`${r.cliente.id}:${mes}`])}
                aoEnviar={() => !exemplo && setEnviados((e) => ({ ...e, [`${r.cliente.id}:${mes}`]: true }))}
                copiado={copiado === r.cliente.id}
                copiar={() => copiar(mensagemDe(r), r.cliente.id)}
                mudar={exemplo ? undefined : (m) => mudar(r.cliente.id, m)}
                remover={exemplo ? undefined : () => setClientes((cs) => cs.filter((c) => c.id !== r.cliente.id))}
              />
            ))}
          </div>
          {!exemplo && <div className="acoes">{botaoLer}</div>}
        </section>

        <section className="secao miolo">
          <div className="conversa-grade">
            <div>
              <h2 className="subtitulo">O que o seu cliente recebe</h2>
              <p className="abre">Toque em Enviar, escolha o contato e a mensagem já vai escrita. O link abre uma página com {nome ? `a marca ${artigo(nome, 'da', 'do')} ${nome}` : 'a sua marca'}: o número para quem emite a nota e o crédito para quem compra.</p>
              <div className="acoes">
                <a className="bt" href={linkDe(destaque)} target="_blank" rel="noreferrer">Abrir a página do cliente</a>
              </div>
            </div>
            <div className="balao">
              <a className="cartao" href={linkDe(destaque)} target="_blank" rel="noreferrer">
                <img src={`/og/credito?k=${codificar(paginaDoResultado(destaque, mes, esc))}`} alt="" width={1200} height={630} loading="lazy" />
                <span>{destaque.cliente.nome}: CBS e IBS das notas de {mesCurto(mes)}</span>
              </a>
              {mensagemDoCliente(destaque, mes, nome, `${origem.replace(/^https?:\/\//, '')}/credito/…`)}
            </div>
          </div>
        </section>

        <section className="miolo" style={{ paddingBottom: '3.5rem' }}>
          <h2 className="subtitulo" style={{ marginBottom: '1.25rem' }}>Perguntas de contador</h2>
          <details>
            <summary>De onde vem a conta?</summary>
            <p>Receita de 12 meses que termina dois meses antes da nota (para março, de fevereiro a janeiro), tabelas dos Anexos I a V para 2027 e 2028 na LC 214/2025 e fatia de CBS e IBS da faixa. Toque em “Ver a conta” em cada cliente para conferir passo a passo.</p>
          </details>
          <details>
            <summary>Isso substitui o PGDAS-D?</summary>
            <p>Não. Se houver diferença, vale o PGDAS-D. A página adianta o número para a nota sair certa desde o primeiro dia do mês.</p>
          </details>
          <details>
            <summary>A Receita não vai fazer isso?</summary>
            <p>O novo PGDAS-D calcula a alíquota, e a Receita planeja deixar os sistemas de nota consultarem esse número, sem data confirmada até 22/12/2026. Alguém ainda precisa levar o número até cada cliente e explicar o que ele significa.</p>
          </details>
          <details>
            <summary>Vale para nota de serviço?</summary>
            <p>A conta é a mesma. A data é que pode mudar: a de produto começa em 1º de março. Para serviço, a previsão era janeiro na maioria dos casos, e a Receita ainda não disse se o adiamento muda isso.</p>
          </details>
          <details>
            <summary>O que vai no link do cliente?</summary>
            <p>Nome da empresa, CNPJ, mês, alíquotas e a marca do escritório. É o que já aparece na nota. Receita e folha ficam no seu aparelho.</p>
          </details>
        </section>

        <Contato escritorio={nome} zap={esc.zap} clientes={exemplo ? 0 : clientes.length} mes={mes} />
      </main>

      <footer className="rodape">
        <div className="miolo">
          <p>Feito com TributoHub, para escritórios de contabilidade. A conta não substitui o PGDAS-D.</p>
          <p><a href="/convite">Montar a página de outro escritório</a></p>
        </div>
      </footer>
    </div>
  );
}

function NotaDestaque({ r, mes, exemplo }: { r: Resultado; mes: Mes; exemplo: boolean }) {
  const a = r.linhas[0]!.aliquota;
  const venda = 10_000;
  const c = (p: number | null) => Math.round(venda * (p ?? 0)) / 100;
  return (
    <figure className="talao">
      <div className="nota">
        <div className="nota-l">
          <div className="campo"><span className="campo-n">{exemplo ? 'Empresa de exemplo' : 'Empresa'}</span><span className="campo-v">{r.cliente.nome}</span></div>
          <div className="campo"><span className="campo-n">Mês da venda</span><span className="campo-v">{mesExtenso(mes)}</span></div>
        </div>
        <div className="nota-l">
          <div className="campo"><span className="campo-n">CBS do Simples, campo pCBSSN</span><Numero valor={a.pCBSSN} risca /></div>
          <div className="campo"><span className="campo-n">IBS do Simples, campo pIBSSN</span><Numero valor={a.pIBSSN} risca /></div>
        </div>
        <div className="nota-l">
          <div className="campo"><span className="campo-n">Valor da venda</span><span className="campo-v">{reais(venda, 2)}</span></div>
          <div className="campo"><span className="campo-n">Crédito de quem compra</span><span className="campo-v">{reais(c(a.pCBSSN) + c(a.pIBSSN), 2)}</span></div>
        </div>
      </div>
      <figcaption className="so-leitor">Os dois números que a nota da empresa precisa mostrar.</figcaption>
    </figure>
  );
}

function LinhaCliente({ r, mes, aberto, alternar, link, mensagem, enviado, aoEnviar, copiado, copiar, mudar, remover }: {
  r: Resultado;
  mes: Mes;
  aberto: boolean;
  alternar: () => void;
  link: string;
  mensagem: string;
  enviado: boolean;
  aoEnviar: () => void;
  copiado: boolean;
  copiar: () => void;
  mudar?: (m: Partial<Cliente>) => void;
  remover?: () => void;
}) {
  const { cliente: c, receita, linhas } = r;
  const varias = linhas.length > 1;
  const idConta = `conta-${c.id}`;
  const ordinal = (n: number) => `${n}ª faixa`;
  return (
    <article className="cli">
      <div>
        <h3 className="cli-nome">{c.nome}</h3>
        <p className="cli-sub">
          {c.porFora ? 'Recolhe CBS e IBS por fora' : varias ? 'Uma alíquota por atividade' : linhas[0]!.nome.includes('Anexo') ? linhas[0]!.nome : `${linhas[0]!.nome}, Anexo ${linhas[0]!.aliquota.anexo}`}
          {r.previa && !c.porFora ? ', prévia' : ''}
        </p>
      </div>
      <div className="cli-nums">
        {c.porFora ? (
          <div className="par">
            <div><span className="campo-n">CBS</span><Numero valor={10.4} casas={1} /></div>
            <div><span className="campo-n">IBS</span><Numero valor={0.1} casas={1} /></div>
          </div>
        ) : (
          linhas.map((l) => (
            <div className="par" key={l.codigo}>
              {varias && <span className="par-rotulo">{rotuloCurto(l.codigo)}, Anexo {l.aliquota.anexo}</span>}
              <div><span className="campo-n">CBS</span><Numero valor={l.aliquota.pCBSSN} /></div>
              <div><span className="campo-n">IBS</span><Numero valor={l.aliquota.pIBSSN} /></div>
            </div>
          ))
        )}
      </div>
      <div className="cli-acoes">
        <a className="bt baixo zap" href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer" onClick={aoEnviar} aria-label={`Enviar para ${c.nome} no WhatsApp`}>Enviar</a>
        <button type="button" className="elo" onClick={alternar} aria-expanded={aberto} aria-controls={idConta}>{aberto ? 'Fechar a conta' : 'Ver a conta'}</button>
        {enviado && <span className="enviado">Enviado</span>}
      </div>
      {r.avisos.length > 0 && (
        <div className="avisos">
          {r.avisos.map((a, i) => <p key={i} className={`aviso ${a.tipo}`}>{a.texto}</p>)}
        </div>
      )}
      {aberto && (
        <div className="conta" id={idConta}>
          {linhas.map((l) => (
            <dl key={l.codigo} style={{ marginBottom: varias ? '1rem' : 0 }}>
              {varias && <><dt><strong style={{ color: 'var(--tinta)' }}>{l.nome}</strong></dt><dd /></>}
              <dt>{receita.meses.length ? `Receita de ${mesCurto(receita.meses[0]!)} a ${mesCurto(receita.meses[receita.meses.length - 1]!)}${receita.inicio ? ', média × 12' : ''}` : 'Receita de 12 meses'}</dt><dd>{reais(receita.valor, 2)}</dd>
              <dt>Alíquota nominal, Anexo {l.aliquota.anexo}, {ordinal(l.aliquota.faixa)}</dt><dd>{pct(l.aliquota.nominal, 2)}%</dd>
              <dt>Parcela a deduzir</dt><dd>{reais(l.aliquota.deduzir, 2)}</dd>
              <dt>Alíquota efetiva do DAS</dt><dd>{pct(l.aliquota.efetiva, 4)}%</dd>
              {r.fatorR !== null && l.codigo === '09' && <><dt>Fator r</dt><dd>{pct(r.fatorR * 100, 1)}%</dd></>}
              <dt>CBS: {l.aliquota.tetoIss ? '(efetiva − 5% de ISS)' : 'efetiva'} × {pct(l.aliquota.parteCbs, 2)}%</dt><dd>{pct(l.aliquota.pCBSSN)}%</dd>
              <dt>{l.aliquota.pIBSSN === null ? 'IBS na 6ª faixa' : `IBS: ${l.aliquota.tetoIss ? '(efetiva − 5% de ISS)' : 'efetiva'} × ${pct(l.aliquota.parteIbs, 2)}%`}</dt><dd>{l.aliquota.pIBSSN === null ? 'fora do DAS' : `${pct(l.aliquota.pIBSSN)}%`}</dd>
              <dt>Atividade na nota (cAtivSN)</dt><dd>{l.codigo}</dd>
            </dl>
          ))}
          {mudar && linhas.length === 1 && (
            <label style={{ display: 'block' }}>
              <span className="rotulo">Atividade principal</span>
              <select
                className="escolha"
                value={c.anexoV ? 'V' : linhas[0]!.codigo}
                onChange={(e) => {
                  const v = e.target.value;
                  mudar(v === 'V' ? { atividades: [{ codigo: '09', receita: 0 }], anexoV: true, industria: false } : { atividades: [{ codigo: v as CodigoAtividade, receita: 0 }], anexoV: false, industria: c.industria && v === '01' });
                }}
              >
                {(Object.entries(ATIVIDADES) as [CodigoAtividade, { nome: string; anexo: string }][]).map(([k, a]) => (
                  <option key={k} value={k}>{k === '09' ? 'Serviços com fator r (Anexo III ou V)' : `${a.nome}${a.nome.includes('Anexo') ? '' : ` (Anexo ${a.anexo})`}`}</option>
                ))}
                <option value="V">Serviços no Anexo V (fator r abaixo de 28%)</option>
              </select>
            </label>
          )}
          {mudar && (
            <label>
              <input type="checkbox" checked={c.porFora} onChange={(e) => mudar({ porFora: e.target.checked })} />
              <span>Este cliente escolheu recolher CBS e IBS por fora do DAS. A nota sai com a alíquota cheia.</span>
            </label>
          )}
          <div className="cli-acoes" style={{ marginTop: '1rem', flexDirection: 'row', alignItems: 'center' }}>
            <a className="elo" href={link} target="_blank" rel="noreferrer">Ver página do cliente</a>
            <button type="button" className="elo" onClick={copiar}>{copiado ? 'Mensagem copiada' : 'Copiar mensagem'}</button>
            {remover && <button type="button" className="elo" onClick={remover}>Tirar da lista</button>}
          </div>
          <span className="so-leitor">Notas de {mesExtenso(mes)}</span>
        </div>
      )}
    </article>
  );
}

function Digitar({ aoAdicionar }: { aoAdicionar: (c: Cliente[]) => void }) {
  const [nome, setNome] = useState('');
  const [atividade, setAtividade] = useState('I');
  const [receita, setReceita] = useState('');
  const [colar, setColar] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  return (
    <div className="caixa">
      <form
        className="form"
        style={{ marginTop: 0 }}
        onSubmit={(e) => {
          e.preventDefault();
          const v = lerLista(`x;${receita}`).linhas[0]?.receita12;
          if (nome.trim().length < 2) return setErro('Escreva o nome do cliente.');
          if (v === undefined) return setErro('Escreva a receita de 12 meses em números, por exemplo 1.200.000.');
          aoAdicionar([clienteDaLista({ nome: nome.trim(), cnpj: null, anexo: atividade === 'IND' ? 'I' : (atividade as 'I'), industria: atividade === 'IND', receita12: v })]);
        }}
      >
        <div><label className="rotulo" htmlFor="d-nome">Cliente</label><input id="d-nome" type="text" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={90} /></div>
        <div>
          <label className="rotulo" htmlFor="d-ativ">O que vende</label>
          <select id="d-ativ" className="escolha" value={atividade} onChange={(e) => setAtividade(e.target.value)}>
            <option value="I">Produtos (comércio)</option>
            <option value="IND">Produtos que fabrica (indústria)</option>
            <option value="III">Serviços do Anexo III</option>
            <option value="IV">Serviços do Anexo IV</option>
            <option value="V">Serviços do Anexo V</option>
          </select>
        </div>
        <div><label className="rotulo" htmlFor="d-rec">Receita dos últimos 12 meses</label><input id="d-rec" type="text" inputMode="decimal" value={receita} onChange={(e) => setReceita(e.target.value)} placeholder="1.200.000,00" /></div>
        <button type="submit" className="bt forte baixo">Calcular este cliente</button>
      </form>
      <form
        className="form"
        style={{ borderTop: '1px dashed var(--linha)', paddingTop: '1.1rem' }}
        onSubmit={(e) => {
          e.preventDefault();
          const { linhas, ignoradas } = lerLista(colar);
          if (!linhas.length) return setErro('Não achei nome e receita em nenhuma linha.');
          setErro(ignoradas.length ? `${ignoradas.length} linha(s) sem nome ou receita ficaram de fora.` : null);
          aoAdicionar(linhas.map(clienteDaLista));
        }}
      >
        <div>
          <label className="rotulo" htmlFor="d-lista">Ou cole a lista da planilha</label>
          <textarea id="d-lista" value={colar} onChange={(e) => setColar(e.target.value)} placeholder={'Padaria Central; comércio; 1.200.000\nReformas Silva; anexo IV; 880.000'} />
          <p className="miudo" style={{ marginTop: '0.3rem' }}>Uma linha por cliente: nome, anexo ou atividade e receita de 12 meses. O CNPJ é opcional.</p>
        </div>
        <button type="submit" className="bt baixo">Calcular a lista</button>
      </form>
      {erro && <p className="erro" role="alert" style={{ marginTop: '0.8rem' }}>{erro}</p>}
    </div>
  );
}
