'use client';
import { useActionState, useEffect, useState } from 'react';
import { registrarContato, type EstadoContato } from '@/app/(aberto)/acoes';

export function Contato({ escritorio, zap, clientes, mes }: { escritorio: string; zap: string; clientes: number; mes: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoContato, FormData>(registrarContato, undefined);
  const [nomeEsc, setNomeEsc] = useState(escritorio);
  useEffect(() => setNomeEsc((v) => v || escritorio), [escritorio]);
  return (
    <section className="faixa secao" id="todo-mes">
      <div className="miolo">
        <h2 className="subtitulo">Quer receber isso pronto todo mês?</h2>
        <p className="abre">Estamos montando a versão que atualiza a carteira sozinha, avisa quem ainda não abriu o link e confere se a nota saiu com o número certo. Deixe seu contato para entrar na primeira turma.</p>
        {estado?.ok ? (
          <p className="caixa" role="status"><strong>Contato recebido.</strong> Avisamos quando a primeira turma abrir.</p>
        ) : (
          <form action={enviar} className="form dois" style={{ maxWidth: '46rem' }}>
            <div><label className="rotulo" htmlFor="k-nome">Seu nome</label><input id="k-nome" name="nome" type="text" required minLength={2} autoComplete="name" /></div>
            <div><label className="rotulo" htmlFor="k-esc">Escritório</label><input id="k-esc" name="escritorio" type="text" required minLength={2} value={nomeEsc} onChange={(e) => setNomeEsc(e.target.value)} autoComplete="organization" /></div>
            <div><label className="rotulo" htmlFor="k-email">E-mail</label><input id="k-email" name="email" type="email" required autoComplete="email" /></div>
            <div><label className="rotulo" htmlFor="k-zap">WhatsApp</label><input id="k-zap" name="zap" type="tel" defaultValue={zap} autoComplete="tel" /></div>
            <div><label className="rotulo" htmlFor="k-cli">Quantos clientes do Simples?</label><input id="k-cli" name="clientes" type="text" inputMode="numeric" /></div>
            <input type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" className="so-leitor" />
            <input type="hidden" name="na_tela" value={clientes} />
            <input type="hidden" name="mes" value={mes} />
            <div className="toda">
              <button type="submit" className="bt forte" disabled={enviando}>{enviando ? 'Enviando' : 'Entrar na primeira turma'}</button>
              {estado?.erro && <p className="erro" role="alert" style={{ marginTop: '0.6rem' }}>{estado.erro}</p>}
              <p className="miudo" style={{ marginTop: '0.7rem' }}>Guardamos seu contato e quantos clientes você tem. Os dados dos clientes não são enviados.</p>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
