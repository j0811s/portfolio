import { GlobalHeader } from '@/src/features/header';
import { GlobalFooter } from '@/src/features/footer';
// バレル（@/src/features/mascot）はナビの部屋と共有するクライアントの部品も出すため、Server Component からは MascotClient だけを読み込む
import { MascotClient } from '@/src/features/mascot/components/MascotClient';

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
