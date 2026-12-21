// Mes plateformes : pays du catalogue (offres « Regarder sur ») et plateformes de l'utilisateur,
// enregistrés dans le profil (et dans les réglages « app », comme la PWA).
import { useState } from 'react';


import Icon from '@/components/Icon';
import Screen from '@/components/Screen';
import { ListRow, Section, ToggleRow } from '@/components/ui';
import PlatformBadge from '@/features/catalog/PlatformBadge';
import { useCatalogPrefs } from '@/features/catalog/prefs';
import { SERVICES } from '@/features/catalog/services';
import { COUNTRIES, countryName } from '@/features/profile/countries';
import { useProfileActions, useSettings } from '@/features/profile/profile';
import { useI18n } from '@/i18n';
import { colors } from '@/theme/tokens';

const IDS = Object.keys(SERVICES).sort((a, b) => SERVICES[a].name.localeCompare(SERVICES[b].name));

export default function MyPlatforms() {
  const { t } = useI18n();
  const prefs = useCatalogPrefs().data;
  const app = useSettings().data?.app ?? {};
  const { update, saveSetting } = useProfileActions();
  const [openCountries, setOpenCountries] = useState(false);
  const region = prefs?.region ?? 'FR';
  const mine = prefs?.mine ?? [];

  function save(next: { region?: string; mine?: string[] }) {
    const r = next.region ?? region;
    const m = next.mine ?? mine;
    update.mutate({ catalog_region: r, favorite_platforms: m });
    saveSetting.mutate({ key: 'app', value: { ...app, catalogRegion: r, myPlatforms: m } });
  }

  return (
    <Screen title={t('platformsPrefs.title')}>
      <Section title={t('platformsPrefs.country')} footer={t('platformsPrefs.countryHint')}>
        <ListRow icon="globe" title={countryName(region)} onPress={() => setOpenCountries(!openCountries)}
          right={<Icon name={openCountries ? 'chevronUp' : 'chevronDown'} size={14} color={colors.textTertiary} />} />
        {openCountries && COUNTRIES.map((c) => (
          <ListRow key={c} title={countryName(c)} onPress={() => { save({ region: c }); setOpenCountries(false); }}
            right={c === region ? <Icon name="check" size={18} color={colors.tint} /> : undefined} />
        ))}
      </Section>
      <Section title={t('platformsPrefs.mine')} footer={t('platformsPrefs.mineHint')}>
        {IDS.map((id) => (
          <ToggleRow key={id} title={SERVICES[id].name} value={mine.includes(id)} leading={<PlatformBadge id={id} size={28} />}
            onChange={(on) => save({ mine: on ? [...mine, id] : mine.filter((x) => x !== id) })} />
        ))}
      </Section>
    </Screen>
  );
}

