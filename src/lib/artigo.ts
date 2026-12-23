const MASCULINO = /^(escrit[oó]rio|grupo|instituto|centro|est[uú]dio|studio|n[uú]cleo|hub|seu|meu)\b/i;

/** "da Contabilidade Silva", mas "do Escritório Silva": o nome do escritório entra em mensagens e rodapés. */
export const artigo = (nome: string, feminino: string, masculino: string) => (MASCULINO.test(nome.trim()) ? masculino : feminino);
