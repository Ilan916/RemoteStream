// Abonnement : formule (bêta gratuite), état, nombre d'appareils et téléphone principal.
// Aucun paiement pendant la bêta.
import Screen from '@/components/Screen';
import { AppText, ListRow, Section } from '@/components/ui';
import { useDevices } from '@/features/devices/devices';
import { useEntitlement } from '@/features/profile/profile';
import { useI18n } from '@/i18n';
import { colors } from '@/theme/tokens';

export default function Subscription() {
  const { t } = useI18n();
  const plan = useEntitlement().data;
  const { devices } = useDevices();
  const primary = devices.find((d) => d.id === plan?.primary_controller_device_id)?.name;
  const value = (text: string) => <AppText variant="body" color={colors.textSecondary}>{text}</AppText>;
  return (
    <Screen title={t('subscription.title')}>
      <Section footer={t('subscription.betaNote')}>
        <ListRow icon="creditcard" title={t('subscription.plan')} right={value(plan ? t(`profile.plans.${plan.plan}`) : '…')} />
        <ListRow icon="checkCircle" title={t('subscription.status')} right={value(plan?.status === 'active' ? t('subscription.active') : t('profile.planInactive'))} />
        <ListRow icon="computer" title={t('subscription.screens')} right={value(plan ? t('subscription.screensValue', { count: plan.max_screens }) : '…')} />
        <ListRow icon="phone" title={t('subscription.primary')} right={value(primary ?? t('subscription.none'))} />
      </Section>
    </Screen>
  );
}
