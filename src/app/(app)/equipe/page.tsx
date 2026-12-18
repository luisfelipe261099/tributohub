import { getContext, getMembers, getProfile, appUrl, memberLabel } from '@/lib/session';
import { TeamView } from './team-view';

export default async function TeamPage() {
  const { supabase, office } = await getContext();
  const [members, me] = await Promise.all([getMembers(), getProfile()]);
  const canManage = me.role === 'owner' || me.role === 'admin';
  const { data: invites } = canManage
    ? await supabase.from('office_invites').select('id, email, role, token, expires_at, accepted_at').is('accepted_at', null).order('created_at', { ascending: false })
    : { data: [] };
  const { data: load } = await supabase.from('clients').select('assigned_to');
  const count = new Map<string, number>();
  for (const c of load ?? []) if (c.assigned_to) count.set(c.assigned_to, (count.get(c.assigned_to) ?? 0) + 1);
  const base = await appUrl();
  return (
    <TeamView
      officeName={office.name}
      meId={me.id}
      canManage={canManage}
      members={members.map((m) => ({ ...m, label: memberLabel(m), clients: count.get(m.id) ?? 0 }))}
      invites={(invites ?? []).map((i) => ({ id: i.id, email: i.email, role: i.role, expires_at: i.expires_at, link: `${base}/signup?convite=${i.token}` }))}
    />
  );
}
