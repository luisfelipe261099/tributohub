'use client';
import { Sparkles } from 'lucide-react';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { loadDemoClients } from './actions';

export function DemoButton({ variant = 'outline' }: { variant?: 'outline' | 'brand' }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      variant={variant}
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const n = await loadDemoClients();
            toast(n ? 'Clientes de exemplo criados com notas fictícias' : 'Os clientes de exemplo já existem', 'ok');
          } catch (e) {
            toast((e as Error).message, 'error');
          }
        })
      }
    >
      <Sparkles className="h-4 w-4" /> {pending ? 'Criando exemplos…' : 'Carregar clientes de exemplo'}
    </Button>
  );
}
