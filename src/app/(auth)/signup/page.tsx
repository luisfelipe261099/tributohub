import { appName } from '@/lib/session';
import { AuthForm } from '../auth-form';
export default function Page() {
  return <AuthForm mode="signup" appName={appName()} />;
}
