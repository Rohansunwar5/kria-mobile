import { StyleSheet, Text } from 'react-native';
import { colors, font } from '@/constants/theme';
import { openLegal, PRIVACY_URL, TERMS_URL } from '@/lib/legal';

/** The agreement line under every way to make an account (LAUNCH-AUDIT B8). */
export function LegalConsent() {
  return (
    <Text style={s.line}>
      By continuing, you agree to Kria&apos;s{' '}
      <Text accessibilityRole="link" accessibilityLabel="Terms of use" style={s.link} onPress={() => openLegal(TERMS_URL)}>Terms of use</Text>
      {' '}and{' '}
      <Text accessibilityRole="link" accessibilityLabel="Privacy policy" style={s.link} onPress={() => openLegal(PRIVACY_URL)}>Privacy policy</Text>.
    </Text>
  );
}

const s = StyleSheet.create({
  line: { fontFamily: font.regular, fontSize: 12, lineHeight: 17, color: colors.text4, textAlign: 'center' },
  link: { fontFamily: font.semibold, color: colors.text3 },
});
