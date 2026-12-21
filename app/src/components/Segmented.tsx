// Sélecteur segmenté natif (UISegmentedControl sur iOS), en apparence sombre.
// Enveloppe typée : la bibliothèque déclare un composant de classe que les types de React 19 refusent.
import NativeSegmented from '@react-native-segmented-control/segmented-control';
import type { ComponentType } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

type NativeProps = {
  values: string[]; selectedIndex: number; appearance?: 'dark' | 'light'; accessibilityLabel?: string;
  onChange: (e: { nativeEvent: { selectedSegmentIndex: number } }) => void; style?: StyleProp<ViewStyle>;
};
const Native = NativeSegmented as unknown as ComponentType<NativeProps>;

export default function Segmented({ values, index, onChange, label, style }: {
  values: string[]; index: number; onChange: (index: number) => void; label: string; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Native values={values} selectedIndex={index} appearance="dark" accessibilityLabel={label} style={style}
      onChange={(e) => onChange(e.nativeEvent.selectedSegmentIndex)} />
  );
}
