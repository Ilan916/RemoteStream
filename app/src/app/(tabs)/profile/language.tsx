// Langue de l'appli : celle du téléphone, ou une langue choisie (gardée dans le compte).
import { getLocales } from 'expo-localization';

import Icon from '@/components/Icon';
import Screen from '@/components/Screen';
import { ListRow, Section } from '@/components/ui';
import { useProfileActions, useSettings } from '@/features/profile/profile';
import { getLanguage, LANGUAGES, setLanguage, useI18n } from '@/i18n';
import { colors } from '@/theme/tokens';

export default function Language() {
  const { t, preference } = useI18n();
  const app = useSettings().data?.app ?? {};
  const { update, saveSetting } = useProfileActions();
  // Langue du téléphone (la première prise en charge), affichée sur la ligne « Automatique »
  const sys = getLocales().map((l) => l.languageCode).find((c) => LANGUAGES.some((l) => l.code === c)) ?? 'fr';
  const systemName = LANGUAGES.find((l) => l.code === sys)?.name ?? '';

  async function choose(p: string) {
    await setLanguage(p);
    const resolved = getLanguage().lang;
    update.mutate({ language: resolved });
    saveSetting.mutate({ key: 'app', value: { ...app, lang: p } });
  }
  const check = (on: boolean) => (on ? <Icon name="check" size={18} color={colors.tint} /> : undefined);

  return (
    <Screen title={t('language.title')}>
      <Section>
        <ListRow title={t('language.system')} subtitle={t('language.systemSub', { name: systemName })} onPress={() => choose('system')} right={check(preference === 'system')} />
        {LANGUAGES.map((l) => <ListRow key={l.code} title={l.name} onPress={() => choose(l.code)} right={check(preference === l.code)} />)}
      </Section>
    </Screen>
  );
}
