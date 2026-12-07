import { GlobalHeader } from '@/src/features/header';
import { GlobalFooter } from '@/src/features/footer';
import { MascotClient } from '@/src/features/mascot';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <GlobalHeader />
      <main>{children}</main>
      <GlobalFooter />
      <MascotClient />
    </>
  );
}
