import { missingSetup } from '@/lib/config';
import { signupOpen } from '@/lib/users';
import { Entry } from '../entry';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Создать аккаунт, Crewmater' };
export default async function Page() { return <Entry mode="signup" closed={!!missingSetup().length || !await signupOpen()} />; }
