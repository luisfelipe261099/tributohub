/** Nome do escritório no endereço (/para/esk-inteligencia-contabil) e cor da marca. */
const ACENTOS: Record<string, string> = {
  inteligencia: 'Inteligência', contabil: 'Contábil', contabeis: 'Contábeis', escritorio: 'Escritório', escritorios: 'Escritórios', gestao: 'Gestão',
  solucoes: 'Soluções', solucao: 'Solução', tributaria: 'Tributária', tributario: 'Tributário', negocios: 'Negócios', servicos: 'Serviços', servico: 'Serviço',
  sao: 'São', joao: 'João', jose: 'José', antonio: 'Antônio', goncalves: 'Gonçalves', araujo: 'Araújo', conceicao: 'Conceição', paraiso: 'Paraíso',
  alianca: 'Aliança', uniao: 'União', precisao: 'Precisão', excelencia: 'Excelência', referencia: 'Referência', agil: 'Ágil', unica: 'Única', facil: 'Fácil',
  estrategia: 'Estratégia', estrategica: 'Estratégica', juridico: 'Jurídico', juridica: 'Jurídica', informacao: 'Informação', organizacao: 'Organização', organizacoes: 'Organizações',
  pericia: 'Perícia', pericias: 'Perícias', parana: 'Paraná', goias: 'Goiás', ceara: 'Ceará', curitibana: 'Curitibana', confianca: 'Confiança',
};
const PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em']);

export const NOME_MAX = 60;

export function paraSlug(nome: string): string {
  return nome
    .replace(/&/g, ' e ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, NOME_MAX);
}

export function doSlug(slug: string): string {
  return slug
    .toLowerCase()
    .split('-')
    .filter(Boolean)
    .map((p, i) => ACENTOS[p] ?? (i > 0 && PEQUENAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ')
    .slice(0, NOME_MAX);
}

export const limparNome = (s: string) => s.replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOME_MAX);

export const COR_PADRAO = '#4F46E5';
export const corValida = (c: string | null | undefined): string => (c && /^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace('#', '').toUpperCase()}` : COR_PADRAO);

/** Endereço que abre a ferramenta com a marca do escritório. */
export function caminhoDoEscritorio(nome: string, cor: string, zap = ''): string {
  const n = limparNome(nome);
  const slug = paraSlug(n) || 'escritorio';
  const q = new URLSearchParams();
  if (doSlug(slug) !== n) q.set('n', n);
  if (corValida(cor) !== COR_PADRAO) q.set('c', corValida(cor).slice(1));
  const z = zap.replace(/\D/g, '');
  if (z) q.set('w', z);
  const s = q.toString();
  return `/para/${slug}${s ? `?${s}` : ''}`;
}

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
/** Texto branco ou escuro sobre a cor da marca, o que der mais contraste. */
export const textoSobre = (hex: string): string => {
  const l = lum(hex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.062 ? '#FFFFFF' : '#14171F';
};
/** Cor da marca escura o bastante para texto em fundo branco (contraste 4,5). */
export function corDeTexto(hex: string): string {
  let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < 24; i++) {
    const h = `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    if (1.05 / (lum(h) + 0.05) >= 4.6) return h.toUpperCase();
    c = c.map((v) => v * 0.92);
  }
  return '#14171F';
}
