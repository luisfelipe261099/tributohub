import { cn } from '@/lib/cn';

type Variant = 'brand' | 'outline' | 'ghost' | 'dark' | 'whatsapp' | 'danger';
const VARIANTS: Record<Variant, string> = {
  brand: 'bg-[var(--brand)] text-white shadow-sm hover:opacity-95',
  outline: 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  dark: 'bg-slate-900 text-white hover:bg-slate-800',
  whatsapp: 'bg-emerald-600 text-white hover:bg-emerald-700',
  danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
};

export function buttonClass(variant: Variant = 'brand', size: 'sm' | 'md' = 'md', className?: string) {
  return cn(
    'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-60',
    size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-sm',
    VARIANTS[variant],
    className,
  );
}

export function Button({
  variant = 'brand',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}
