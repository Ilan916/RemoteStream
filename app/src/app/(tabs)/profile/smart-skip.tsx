// Smart Skip : automatisations de lecture (intro, récap, générique, épisode suivant…),
// générales ou par plateforme. Enregistré dans le compte : l'extension l'applique d'elle-même.
// Ce que chaque plateforme permet vient de l'extension (connue quand l'ordinateur est allumé).
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { IconName } from '@/components/Icon';
import Screen from '@/components/Screen';
import { AppText, Button, Section, ToggleRow } from '@/components/ui';
import { SERVICES } from '@/features/catalog/services';
import { SKIP_DEFAULT, useProfileActions, useSettings, type SkipPrefs } from '@/features/profile/profile';
import { useRemote } from '@/features/remote/remote';
import { useI18n } from '@/i18n';
import { colors, space } from '@/theme/tokens';

const ITEMS: { key: string; icon: IconName }[] = [
  { key: 'intro', icon: 'skipForward' }, { key: 'recap', icon: 'back' }, { key: 'credits', icon: 'film' },
  { key: 'next', icon: 'nextEpisode' }, { key: 'continue', icon: 'play' }, { key: 'previews', icon: 'fullscreen' },
];

export default function SmartSkip() {
  const { t } = useI18n();
  const prefs = useSettings().data?.smart_skip ?? SKIP_DEFAULT;
  const support = useRemote().skipSupport;
  const { saveSetting } = useProfileActions();
  const [platform, setPlatform] = useState('all');

  // Plateformes qui ont au moins une automatisation (toutes si l'ordinateur n'a pas encore répondu)
  const platforms = Object.keys(support ?? {}).filter((id) => SERVICES[id] && support![id].length);
  const supported = (key: string) => {
    if (!support) return key !== 'previews';
    if (platform === 'all') return Object.values(support).some((l) => l.includes(key));
    return (support[platform] ?? []).includes(key);
  };
  const over = platform === 'all' ? {} : prefs.platforms[platform] ?? {};

  function change(fn: (p: SkipPrefs) => void) {
    const next: SkipPrefs = JSON.parse(JSON.stringify(prefs));
    fn(next);
    saveSetting.mutate({ key: 'smart_skip', value: next });
  }

  return (
    <Screen title={t('skip.title')}>
      <AppText variant="body" color={colors.textSecondary} style={styles.intro}>{t('skip.intro')}</AppText>
      <Section>
        <ToggleRow icon="bolt" title={t('skip.enabled')} subtitle={prefs.enabled ? t('skip.heroOn') : t('skip.heroOff')}
          value={prefs.enabled} onChange={(v) => change((p) => { p.enabled = v; })} />
      </Section>

      {platforms.length > 0 && (
        <View style={styles.block}>
          <AppText variant="footnote" color={colors.textSecondary} style={styles.caps}>{t('skip.platform').toUpperCase()}</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {['all', ...platforms].map((id) => (
              <Pressable key={id} onPress={() => setPlatform(id)} accessibilityRole="tab" accessibilityState={{ selected: platform === id }}
                style={[styles.chip, platform === id && styles.chipOn]}>
                <AppText variant="footnote" color={platform === id ? colors.onBrand : colors.textSecondary} style={styles.bold}>
                  {id === 'all' ? t('skip.all') : SERVICES[id].name}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      <Section footer={support ? undefined : t('skip.unknown')}>
        {ITEMS.map((it) => {
          const ok = supported(it.key);
          const value = it.key in over ? over[it.key] : !!prefs.general[it.key];
          const sub = !ok ? (platform === 'all' ? t('skip.notYet') : t('skip.notOn', { service: SERVICES[platform]?.name ?? '' }))
            : it.key in over ? `${t(`skip.items.${it.key}.sub`)} · ${t('skip.custom')}` : t(`skip.items.${it.key}.sub`);
          return (
            <ToggleRow key={it.key} icon={it.icon} title={t(`skip.items.${it.key}.title`)} subtitle={sub}
              value={ok && value} disabled={!ok || !prefs.enabled}
              onChange={(v) => change((p) => {
                if (platform === 'all') p.general[it.key] = v;
                else p.platforms[platform] = { ...p.platforms[platform], [it.key]: v };
              })} />
          );
        })}
      </Section>
      {Object.keys(over).length > 0 && (
        <Button title={t('skip.reset')} kind="plain" onPress={() => change((p) => { delete p.platforms[platform]; })} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: space.xs },
  block: { marginTop: space.lg, gap: space.xs },
  caps: { marginLeft: space.md },
  chips: { gap: space.xs },
  chip: { minHeight: 34, paddingHorizontal: space.sm, borderRadius: 17, backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.brand },
  bold: { fontWeight: '600' },
});
