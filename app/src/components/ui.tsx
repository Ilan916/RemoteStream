// Composants de base playremo : texte, boutons, lignes de liste, sections, états vides,
// squelettes. Zones de toucher ≥ 44 pt, retour visuel immédiat à l'appui, libellés
// d'accessibilité, couleurs uniquement depuis les tokens.
import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import {
  ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputInstance, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';

import Icon, { type IconName } from '@/components/Icon';
import { colors, radius, space, touch, type, type TypeVariant } from '@/theme/tokens';

// ---------- Texte ----------
type AppTextProps = TextProps & { variant?: TypeVariant; color?: string; center?: boolean };
// Grands titres : croissance limitée aux très grandes tailles de texte (comme les titres iOS),
// le reste du texte suit entièrement le réglage du téléphone.
const MAX_SCALE: Partial<Record<keyof typeof type, number>> = { largeTitle: 1.5, title: 1.8 };

export function AppText({ variant = 'body', color = colors.text, center, style, ...rest }: AppTextProps) {
  return <Text maxFontSizeMultiplier={MAX_SCALE[variant]} {...rest} style={[type[variant], { color }, center && { textAlign: 'center' }, style]} />;
}

// ---------- Bouton ----------
type ButtonKind = 'primary' | 'secondary' | 'plain' | 'danger';
type ButtonProps = Omit<PressableProps, 'children'> & {
  title: string;
  kind?: ButtonKind;
  icon?: IconName;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};
export function Button({ title, kind = 'primary', icon, loading, disabled, onPress, style, ...rest }: ButtonProps) {
  const fg = kind === 'primary' ? colors.onBrand : kind === 'danger' ? colors.danger : kind === 'plain' ? colors.tint : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={(e) => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && { backgroundColor: colors.brand },
        (kind === 'secondary' || kind === 'danger') && { backgroundColor: colors.surface2 },
        kind === 'plain' && styles.buttonPlain,
        pressed && { opacity: 0.72 },
        (disabled || loading) && { opacity: 0.45 },
        style,
      ]}
      {...rest}>
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon && <Icon name={icon} size={19} color={fg} />}
          <AppText variant="headline" color={fg}>{title}</AppText>
        </>
      )}
    </Pressable>
  );
}

// ---------- Champ de saisie : libellé visible, aide ou erreur sous le champ ----------
type FieldProps = TextInputProps & { ref?: Ref<TextInputInstance>; label: string; hint?: string; error?: string; secureToggle?: { show: string; hide: string } };
export function Field({ ref, label, hint, error, secureToggle, style, ...rest }: FieldProps) {
  const [hidden, setHidden] = useState(true);
  return (
    <View style={styles.field}>
      <AppText variant="subhead" color={colors.textSecondary}>{label}</AppText>
      <View style={[styles.inputWrap, !!error && { borderColor: colors.danger }]}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.tint}
          keyboardAppearance="dark"
          accessibilityLabel={label}
          accessibilityHint={error || hint}
          {...rest}
          secureTextEntry={secureToggle ? hidden : rest.secureTextEntry}
          style={[styles.input, style]}
        />
        {secureToggle && (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={hidden ? secureToggle.show : secureToggle.hide}
            style={styles.inputAction}>
            <Icon name={hidden ? 'eye' : 'eyeOff'} size={20} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>
      {(error || hint) && (
        <AppText variant="footnote" color={error ? colors.danger : colors.textSecondary} accessibilityLiveRegion={error ? 'polite' : 'none'}>
          {error || hint}
        </AppText>
      )}
    </View>
  );
}

// ---------- Ligne avec interrupteur (toute la ligne bascule, libellé lu par VoiceOver) ----------
export function ToggleRow({ title, subtitle, value, onChange, disabled, icon, leading }: {
  title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; icon?: IconName; leading?: ReactNode;
}) {
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={[styles.row, disabled && { opacity: 0.5 }]}>
      {leading}
      {icon && <View style={styles.rowIcon}><Icon name={icon} size={20} color={colors.tint} /></View>}
      <View style={styles.rowMain}>
        <AppText variant="body">{title}</AppText>
        {subtitle && <AppText variant="subhead" color={colors.textSecondary}>{subtitle}</AppText>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.brand, false: colors.surface3 }}
        ios_backgroundColor={colors.surface3}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Pressable>
  );
}

// ---------- Barre de progression (avancement entre 0 et 1) ----------
export function ProgressBar({ value, color = colors.tint, height = 4, style }: { value: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  if (!(value > 0)) return null;
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: colors.surface3, overflow: 'hidden' }, style]}>
      <View style={{ width: `${Math.max(2, Math.round(value * 100))}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

// ---------- Listes ----------
export function Section({ title, children, footer }: { title?: string; children: ReactNode; footer?: string }) {
  return (
    <View style={styles.section}>
      {title && <AppText variant="footnote" color={colors.textSecondary} style={styles.sectionTitle}>{title.toUpperCase()}</AppText>}
      <View style={styles.group}>{children}</View>
      {footer && <AppText variant="footnote" color={colors.textSecondary} style={styles.sectionFooter}>{footer}</AppText>}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  /** Petites étiquettes sous le texte (« Ce téléphone », « Principal ») */
  tags?: string[];
  icon?: IconName;
  iconColor?: string;
  right?: ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  onPress?: () => void;
  accessibilityHint?: string;
};
export function ListRow({ title, subtitle, tags, icon, iconColor = colors.tint, right, chevron, destructive, onPress, accessibilityHint }: RowProps) {
  const content = (pressed: boolean) => (
    <View style={[styles.row, pressed && { backgroundColor: colors.surface3 }]}>
      {icon && <View style={styles.rowIcon}><Icon name={icon} size={20} color={destructive ? colors.danger : iconColor} /></View>}
      <View style={styles.rowMain}>
        <AppText variant="body" color={destructive ? colors.danger : colors.text}>{title}</AppText>
        {/* Pas de coupure : aux grandes tailles de texte, le libellé passe à la ligne */}
        {subtitle && <AppText variant="subhead" color={colors.textSecondary}>{subtitle}</AppText>}
        {!!tags?.length && (
          <View style={styles.tags}>
            {tags.map((x) => <View key={x} style={styles.tag}><AppText variant="caption" color={colors.brandLight} style={styles.tagText}>{x}</AppText></View>)}
          </View>
        )}
      </View>
      {right}
      {chevron && <Icon name="chevronRight" size={15} color={colors.textTertiary} />}
    </View>
  );
  if (!onPress) return content(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[title, subtitle, ...(tags ?? [])].filter(Boolean).join(', ')} accessibilityHint={accessibilityHint} onPress={onPress}>
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}
export const Separator = () => <View style={styles.separator} />;

// ---------- États ----------
export function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={styles.empty} accessibilityRole="summary">
      <View style={styles.emptyIcon}><Icon name={icon} size={28} color={colors.tint} /></View>
      <AppText variant="headline" center>{title}</AppText>
      {text && <AppText variant="subhead" color={colors.textSecondary} center style={{ maxWidth: 320 }}>{text}</AppText>}
      {action}
    </View>
  );
}

// Squelette de chargement : pulsation douce (coupée si « Réduire les animations »)
export function Skeleton({ width, height, radius: r = radius.sm, style }: { width: number | `${number}%`; height: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const opacity = useSharedValue(0.5);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (reduceMotion) return;
    opacity.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
    return () => cancelAnimation(opacity);
  }, [opacity, reduceMotion]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View accessibilityElementsHidden style={[{ width, height, borderRadius: r, backgroundColor: colors.surface2 }, pulse, style]} />;
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs, marginTop: space.xxs },
  tag: { backgroundColor: colors.brandSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: { fontWeight: '600' },
  field: { gap: space.xxs + 2 },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: radius.sm,
    backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line,
  },
  input: { flex: 1, minHeight: 52, paddingHorizontal: space.md, color: colors.text, fontSize: 17 },
  inputAction: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center', marginRight: space.xxs },
  button: {
    minHeight: 52, borderRadius: radius.md, paddingHorizontal: space.lg,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs,
  },
  buttonPlain: { minHeight: touch.min, backgroundColor: 'transparent' },
  section: { marginTop: space.lg },
  sectionTitle: { marginHorizontal: space.md, marginBottom: space.xs, letterSpacing: 0.4 },
  sectionFooter: { marginHorizontal: space.md, marginTop: space.xs },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  rowIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, gap: 2 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 60 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
  emptyIcon: { width: 60, height: 60, borderRadius: 18, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.xxs },
});
