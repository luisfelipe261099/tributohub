'use client';
import { CheckCheck } from 'lucide-react';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { markAllRead } from './actions';

export function MarkReadButton() {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => markAllRead())}>
      <CheckCheck className="h-4 w-4" /> Marcar todos como lidos
    </Button>
  );
}
