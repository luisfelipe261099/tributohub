import { unzipSync, strFromU8 } from 'fflate';

export interface XmlFile {
  name: string;
  content: string;
}

export const LIMITS = {
  maxUploadBytes: 50 * 1024 * 1024, // 50 MB por envio
  maxUncompressedBytes: 300 * 1024 * 1024, // proteção contra zip bomb
  maxFiles: 5000,
  maxXmlBytes: 5 * 1024 * 1024,
};

function decode(bytes: Uint8Array): string {
  const head = strFromU8(bytes.subarray(0, 200), true);
  // NF-e é UTF-8; alguns emissores antigos geram ISO-8859-1
  if (/encoding=["']ISO-8859-1["']/i.test(head)) return new TextDecoder('latin1').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

/** Recebe arquivos enviados (.xml ou .zip) e devolve a lista de XMLs. */
export function collectXmlFiles(files: { name: string; bytes: Uint8Array }[]): {
  xmls: XmlFile[];
  errors: { file: string; error: string }[];
} {
  const xmls: XmlFile[] = [];
  const errors: { file: string; error: string }[] = [];
  let uncompressed = 0;

  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith('.xml')) {
      if (f.bytes.length > LIMITS.maxXmlBytes) {
        errors.push({ file: f.name, error: 'XML maior que 5 MB' });
        continue;
      }
      xmls.push({ name: f.name, content: decode(f.bytes) });
    } else if (lower.endsWith('.zip')) {
      try {
        const entries = unzipSync(f.bytes, {
          filter: (entry) => {
            const n = entry.name.toLowerCase();
            if (!n.endsWith('.xml') || n.includes('__macosx/')) return false;
            if (entry.originalSize > LIMITS.maxXmlBytes) {
              errors.push({ file: entry.name, error: 'XML maior que 5 MB' });
              return false;
            }
            uncompressed += entry.originalSize;
            if (uncompressed > LIMITS.maxUncompressedBytes) throw new Error('ZIP descompactado passa de 300 MB');
            return true;
          },
        });
        for (const [name, bytes] of Object.entries(entries)) {
          xmls.push({ name: name.split('/').pop() || name, content: decode(bytes) });
        }
      } catch (e) {
        errors.push({ file: f.name, error: `ZIP inválido: ${(e as Error).message}` });
      }
    } else if (!lower.endsWith('.csv')) {
      errors.push({ file: f.name, error: 'Formato não suportado (use .xml ou .zip)' });
    }
    if (xmls.length > LIMITS.maxFiles) {
      errors.push({ file: f.name, error: `Limite de ${LIMITS.maxFiles} XMLs por envio` });
      xmls.length = LIMITS.maxFiles;
      break;
    }
  }
  return { xmls, errors };
}
