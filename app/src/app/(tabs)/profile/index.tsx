// Profil (en attendant l'étape Profil) : compte, Mes appareils, déconnexion.
import { useRouter } from 'expo-router';

import Screen from '@/components/Screen';
import { ListRow, Section } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function Profile() {
  const { t } = useI18n();
  const router = useRouter();
  const { session } = useSession();
  return (
    <Screen title={t('profile.title')}>
      <Section>
        <ListRow icon="person" title={session?.user.email ?? ''} />
      </Section>
      <Section>
        <ListRow icon="computer" title={t('devices.title')} subtitle={t('devices.rowSub')} chevron onPress={() => router.push('/profile/devices')} />
      </Section>
      <Section>
        <ListRow icon="signOut" title={t('auth.signOut')} destructive onPress={() => supabase.auth.signOut()} />
      </Section>
    </Screen>
  );
}
