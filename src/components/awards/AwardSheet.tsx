import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AwardBadgeFor } from '@/components/awards/AwardGrid';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Bar } from '@/components/room/ResultMoment';
import { colors, display, font, metals } from '@/constants/theme';
import { ladderNext, realCount, type Award } from '@/lib/awardsView';
import { formatIstDate } from '@/lib/streakView';

/** Mock 1g detail sheet: the badge large, tier, name, what it means, how it's earned, progress. */
export function AwardSheet({ award, onClose }: { award: Award | null; onClose: () => void }) {
  return (
    <BottomSheet open={!!award} onClose={onClose}>
      {award ? <AwardDetail award={award} onDone={onClose} /> : null}
    </BottomSheet>
  );
}

/** The detail sheet's body, for a sheet that shows it in place (HonoursSheet). */
export function AwardDetail({ award: a, onDone }: { award: Award; onDone: () => void }) {
  if (a.ladder) return <MilestoneDetail award={a} onDone={onDone} />;
  return (
    <View style={s.body}>
      <View style={{ marginTop: 12 }}>
        <AwardBadgeFor award={a} size={176} shine />
      </View>
      <Text style={[s.tier, { color: a.earned ? metals[a.metal].base : colors.text3 }]}>{a.tier}</Text>
      <Text style={[display(32), { textAlign: 'center' }]}>{a.name}</Text>
      <Text style={s.desc}>{a.description}</Text>
      <View style={s.rows}>
        <View style={s.row}>
          <Text style={s.key}>{"How it's earned"}</Text>
          <Text style={s.value}>{a.criteria}</Text>
        </View>
        {a.status ? (
          <View style={s.row}>
            <Text style={s.key}>{a.status.label}</Text>
            <Text style={s.value}>{a.status.value}</Text>
          </View>
        ) : null}
      </View>
      {a.tournamentId ? (
        <Button
          label="View tournament"
          onPress={() => { onDone(); router.push(`/tournament/${a.tournamentId}`); }}
          style={{ alignSelf: 'stretch', height: 52, marginTop: 4 }}
        />
      ) : null}
      <Button variant="secondary" label="Done" onPress={onDone} style={{ alignSelf: 'stretch', height: 52, marginTop: a.tournamentId ? 0 : 4 }} />
    </View>
  );
}

/**
 * A milestone's sheet (streak spec §6.4): the coin, its whole ladder with this
 * tier marked, when it was earned, and the next step. Silver only — the one
 * accent is the next module's bar.
 */
function MilestoneDetail({ award: a, onDone }: { award: Award; onDone: () => void }) {
  const { tiers, have, unit } = a.ladder!;
  const next = ladderNext(a);
  return (
    <View style={s.body}>
      <View style={{ marginTop: 12 }}>
        <AwardBadgeFor award={a} size={112} shine />
      </View>
      <Text style={[s.tier, { color: a.earned ? metals[a.metal].base : colors.text3 }]}>{a.tier}</Text>
      <Text style={[display(32), { textAlign: 'center' }]}>{a.name}</Text>
      <Text style={s.desc}>{a.earned ? 'Counted from every match you play.' : 'Quick matches count the same as tournament ones.'}</Text>
      <View
        accessible
        accessibilityLabel={`Tier ${tiers.findIndex((t) => String(t.target) === a.glyph) + 1} of ${tiers.length}: ${a.glyph} ${unit}.`}
        style={s.ladder}
      >
        {tiers.map((t) => {
          const selected = String(t.target) === a.glyph;
          return (
            <View key={t.target} testID={`ladder-tier-${t.target}`} importantForAccessibility="no-hide-descendants" style={[s.tierChip, selected && s.tierChipOn]}>
              <AwardBadgeFor award={{ ...a, metal: t.earned ? 'silver' : 'locked', glyph: String(t.target), sub: undefined, progress: undefined }} size={36} />
              <Text style={[s.tierTarget, selected && { color: colors.text }]}>{t.target}</Text>
            </View>
          );
        })}
      </View>
      {a.earned ? (
        <View style={s.rows}>
          {a.awardedAt ? (
            <View style={[s.row, s.mRow]}>
              <Text style={[s.key, s.m14]}>Earned</Text>
              <Text style={[s.value, s.m14]}>{formatIstDate(a.awardedAt)}</Text>
            </View>
          ) : null}
          <View style={[s.row, s.mRow]}>
            <Text style={[s.key, s.m14]}>Progress</Text>
            <Text style={[s.value, s.m14]}>{realCount(unit, have)}</Text>
          </View>
        </View>
      ) : null}
      <View style={s.next}>
        {next ? (
          <>
            <View style={s.nextHead}>
              <Text style={s.key}>{next.head}</Text>
              <Text style={s.nextCount}><Text style={{ fontFamily: font.semibold, color: colors.text }}>{next.have}</Text>{` of ${next.target}`}</Text>
            </View>
            <Bar from={Math.min(1, next.have / next.target)} to={Math.min(1, next.have / next.target)} animate={false} skipped={false} />
            <Text style={s.nextMore}>{next.more}</Text>
          </>
        ) : (
          <Text style={s.nextMore}>Top of the ladder.</Text>
        )}
      </View>
      <Button variant="secondary" label="Done" onPress={onDone} style={{ alignSelf: 'stretch', height: 52, marginTop: 4 }} />
    </View>
  );
}

const s = StyleSheet.create({
  body: { alignItems: 'center', gap: 16, paddingHorizontal: 4 },
  tier: { fontFamily: font.semibold, fontSize: 12 },
  desc: { maxWidth: 300, textAlign: 'center', fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.text2 },
  rows: { alignSelf: 'stretch', marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 13, borderTopWidth: 1, borderTopColor: colors.cardLine },
  key: { fontFamily: font.regular, fontSize: 13, color: colors.text3 },
  value: { flexShrink: 1, maxWidth: 200, textAlign: 'right', fontFamily: font.semibold, fontSize: 13, color: colors.text, fontVariant: ['tabular-nums'] },
  ladder: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 2 },
  mRow: { borderTopColor: colors.lineStrong }, // spec §6.4 line2
  m14: { fontSize: 14 },
  tierChip: { alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 4, borderRadius: 14 },
  tierChipOn: { backgroundColor: colors.surface2 },
  tierTarget: { fontFamily: font.regular, fontSize: 11.5, color: colors.text3, fontVariant: ['tabular-nums'] },
  next: { alignSelf: 'stretch', paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.cardLine, gap: 9 },
  nextHead: { flexDirection: 'row', justifyContent: 'space-between' },
  nextCount: { fontFamily: font.regular, fontSize: 13, color: colors.text3, fontVariant: ['tabular-nums'] },
  nextMore: { fontFamily: font.regular, fontSize: 13, color: colors.text3 },
});
