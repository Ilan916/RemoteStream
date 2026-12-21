// Profil (socle) : déconnexion seulement ; le reste arrive à l'étape Profil.
import Screen from '@/components/Screen';
import { ListRow, Section } from '@/components/ui';
import { useI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';

export default function Profile() {
  const { t } = useI18n();
  const { session } = useSession();
  return (
    <Screen title={t('profile.title')}>
      <Section>
        <ListRow icon="person" title={session?.user.email ?? ''} />
        <ListRow icon="signOut" title={t('auth.signOut')} destructive onPress={() => supabase.auth.signOut()} />
      </Section>
    </Screen>
  );
}
