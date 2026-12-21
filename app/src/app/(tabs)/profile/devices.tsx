// Mes appareils : ordinateurs associés, téléphones du compte, et « Associer un ordinateur ».
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/components/Icon';
import Screen from '@/components/Screen';
import { Button, EmptyState, ListRow, Section, Skeleton } from '@/components/ui';
import { getLanguage, useI18n } from '@/i18n';
import { getControllerId, useDevices, type DeviceRow } from '@/features/devices/devices';
import { ago } from '@/lib/time';
import { colors, radius, space } from '@/theme/tokens';

const KIND_ICON: Record<string, IconName> = { browser_extension: 'computer', ios_phone: 'phone', android_phone: 'phone', pwa: 'phone', apple_watch: 'watch', wear_os: 'watch' };

export default function Devices() {
  const { t } = useI18n();
  const router = useRouter();
  const { devices, primary, loading, error, reload } = useDevices();
  const locale = getLanguage().locale;
  const computers = devices.filter((d) => d.role !== 'controller');
  const phones = devices.filter((d) => d.role === 'controller');

  const row = (d: DeviceRow) => {
    const seen = d.last_seen_at ? t('devices.seen', { ago: ago(d.last_seen_at, locale, t) }) : t('devices.added', { ago: ago(d.created_at, locale, t) });
    const tags = [d.id === getControllerId() && t('devices.thisPhone'), d.id === primary && t('devices.primary')].filter(Boolean) as string[];
    return (
      <ListRow
        key={d.id}
        icon={KIND_ICON[d.kind] ?? 'tv'}
        title={d.name}
        subtitle={`${t(`devices.kinds.${d.kind}`)} · ${seen}`}
        tags={tags}
        chevron
        onPress={() => router.push({ pathname: '/profile/device/[id]', params: { id: d.id } })}
      />
    );
  };

  return (
    <Screen title={t('devices.title')}>
      {loading ? (
        <View style={styles.skeletons}>{[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={60} radius={radius.md} />)}</View>
      ) : error ? (
        <EmptyState icon="wifiOff" title={t('devices.loadError')} text={t('auth.errors.network')} action={<Button title={t('common.retry')} kind="secondary" onPress={reload} />} />
      ) : (
        <>
          <Section title={t('devices.computers')}>
            {computers.length ? computers.map(row) : <ListRow icon="computer" iconColor={colors.textTertiary} title={t('devices.empty')} subtitle={t('devices.emptyText')} />}
            <ListRow icon="plus" title={t('devices.add')} onPress={() => router.push('/pair')} />
          </Section>
          {phones.length > 0 && <Section title={t('devices.phones')} footer={t('devices.primaryHint')}>{phones.map(row)}</Section>}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeletons: { gap: space.xs, marginTop: space.md },
});
