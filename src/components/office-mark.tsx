/* eslint-disable @next/next/no-img-element */
import { initials } from '@/lib/format';
import { cn } from '@/lib/cn';

export function OfficeMark({ name, logoUrl, color, size = 32, className }: { name: string; logoUrl?: string | null; color: string; size?: number; className?: string }) {
  if (logoUrl)
    return <img src={logoUrl} alt={name} width={size} height={size} className={cn('shrink-0 rounded-lg object-contain', className)} style={{ width: size, height: size }} />;
  return (
    <div
      className={cn('flex shrink-0 items-center justify-center rounded-lg font-bold text-white shadow-sm', className)}
      style={{ backgroundColor: color, width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials(name)}
    </div>
  );
}
