// « Toutes les plateformes » : tout le catalogue, à ouvrir sur l'ordinateur.
import { ScrollView, StyleSheet } from 'react-native';

import { AppText, ListRow, Section } from '@/components/ui';
import { SERVICES } from '@/features/catalog/services';
import { useOpenOnComputer } from '@/features/remote/open';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

const IDS = Object.keys(SERVICES).sort((a, b) => SERVICES[a].name.localeCompare(SERVICES[b].name));

export default function Platforms() {
  const { t } = useI18n();
  const { openService } = useOpenOnComputer();
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AppText variant="title" accessibilityRole="header">{t('home.allPlatforms')}</AppText>
      <Section>
        {IDS.map((id) => (
          <ListRow key={id} icon="tv" iconColor={SERVICES[id].color} title={SERVICES[id].name} chevron onPress={() => openService(id)}
            accessibilityHint={t('home.openOn', { service: SERVICES[id].name })} />
        ))}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: space.md, paddingTop: space.lg, paddingBottom: space.xxl },
});
