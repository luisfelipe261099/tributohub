import localFont from 'next/font/local';
import './aberto.css';

const fonte = localFont({
  src: './fonts/instrument-sans.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--fonte',
  declarations: [{ prop: 'font-stretch', value: '75% 100%' }],
});

/** Páginas abertas, sem login: ferramenta do escritório, página do cliente e convite. */
export default function LayoutAberto({ children }: { children: React.ReactNode }) {
  return <div className={`${fonte.variable} alq`}>{children}</div>;
}
