/** Extrai o texto de um PDF no próprio aparelho. A biblioteca só é baixada quando alguém escolhe um arquivo. */
export interface Pedaco {
  str: string;
  x: number;
  y: number;
  fim: number;
}

/** Junta os pedaços na mesma altura em linhas, da esquerda para a direita e de cima para baixo. */
export function montarLinhas(pedacos: Pedaco[]): string {
  const linhas: { y: number; itens: Pedaco[] }[] = [];
  for (const p of [...pedacos].sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (!p.str.trim()) continue;
    const l = linhas[linhas.length - 1];
    if (l && Math.abs(l.y - p.y) <= 2.5) l.itens.push(p);
    else linhas.push({ y: p.y, itens: [p] });
  }
  return linhas
    .map((l) => {
      let texto = '';
      let fim = -Infinity;
      for (const p of l.itens.sort((a, b) => a.x - b.x)) {
        texto += (texto && p.x - fim > 0.8 ? ' ' : '') + p.str;
        fim = p.fim;
      }
      return texto;
    })
    .join('\n');
}

type PdfJs = typeof import('pdfjs-dist');

/** @param pdfjs biblioteca já carregada (o teste passa a versão do Node) */
export async function textoDoPdf(pdfjs: PdfJs, dados: Uint8Array): Promise<string> {
  const tarefa = pdfjs.getDocument({ data: dados, useSystemFonts: true });
  const doc = await tarefa.promise;
  try {
    const paginas: string[] = [];
    // o que interessa fica nas primeiras páginas, mesmo em extratos com muitas atividades
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const pagina = await doc.getPage(i);
      const conteudo = await pagina.getTextContent();
      const pedacos: Pedaco[] = [];
      for (const it of conteudo.items) {
        if (!('str' in it)) continue;
        const x = it.transform[4] as number;
        pedacos.push({ str: it.str, x, y: it.transform[5] as number, fim: x + it.width });
      }
      paginas.push(montarLinhas(pedacos));
    }
    return paginas.join('\n');
  } finally {
    await tarefa.destroy();
  }
}

let carregada: Promise<PdfJs> | null = null;
export function carregarPdfJs(): Promise<PdfJs> {
  carregada ??= (async () => {
    // versão "legacy": funciona também em celulares mais antigos
    const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.min.mjs')) as unknown as PdfJs;
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
    return pdfjs;
  })().catch((e) => {
    carregada = null;
    throw e;
  });
  return carregada;
}
