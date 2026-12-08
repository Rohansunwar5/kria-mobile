import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, FadeIn, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { colors, spring } from '@/constants/theme';
import { staggerDelay } from '@/lib/motion';
import { slotKinds, slotsLabel, streakRun, type SlotKind } from '@/lib/streakView';

const SIZES = {
  md: { h: 36, gap: 6, circle: 30, icon: 18, dot: 6, ring: 1.5 },
  sm: { h: 26, gap: 4, circle: 20, icon: 13, dot: 4, ring: 1.25 },
};

/**
 * The last 8 weeks, oldest first (streak spec §6.6). The current run sits on
 * an accentTint pill; this week, once played, is the streak's one solid accent.
 *
 * `enter` fades the cells in 40ms apart (Profile; none under reduced motion).
 * `fill` is the result moment's beat: this week starts open, then at `fill.at`
 * its cell pops in and the pill grows by one cell. Not animating, or skipped,
 * shows the final state at once.
 */
export function StreakSlots({ weeks, current, size, enter, fill, a11y = true }: {
  weeks: boolean[];
  current: number;
  size: 'md' | 'sm';
  enter?: boolean;
  fill?: { at: number; animate: boolean; skipped: boolean };
  /** False when a parent row carries the label (the result moment). */
  a11y?: boolean;
}) {
  const z = SIZES[size];
  const reduced = useReducedMotion();
  const kinds = slotKinds(weeks, current);
  const run = streakRun(weeks, current);
  const [w, setW] = useState(0);
  const cell = w ? (w - 7 * z.gap) / 8 : 0;
  const span = (n: number) => n * cell + (n - 1) * z.gap;

  const playing = !!fill && fill.animate && !fill.skipped;
  const v = useSharedValue(playing ? 0 : 1); // this week's pop
  const g = useSharedValue(playing ? 0 : 1); // the pill's last cell
  useEffect(() => {
    if (!fill?.animate) return;
    v.set(withDelay(fill.at, withTiming(1, { duration: 300 })));
    g.set(withDelay(fill.at, withSpring(1, spring.snappy)));
    return () => {
      cancelAnimation(v);
      cancelAnimation(g);
    };
  }, [fill?.animate, fill?.at, v, g]);
  useEffect(() => {
    if (!fill?.skipped) return;
    cancelAnimation(v);
    cancelAnimation(g);
    v.set(1);
    g.set(1);
  }, [fill?.skipped, v, g]);

  // The pill grows from the run before this week (at least one cell) to the run now.
  const len = run ? run.end - run.start + 1 : 0;
  const fromW = span(fill && weeks[7] ? Math.max(1, len - 1) : len);
  const toW = span(len);
  const pill = useAnimatedStyle(() => ({ width: fromW + (toW - fromW) * g.get() }));
  const pop = useAnimatedStyle(() => ({
    opacity: v.get() > 0 ? 1 : 0,
    transform: [{ scale: interpolate(v.get(), [0, 0.55, 1], [0.6, 1.12, 1]) }],
  }));
  const ringGone = useAnimatedStyle(() => ({ opacity: v.get() > 0 ? 0 : 1 }));

  return (
    <View
      accessible={a11y}
      accessibilityLabel={a11y ? slotsLabel(weeks) : undefined}
      importantForAccessibility={a11y ? 'yes' : 'no-hide-descendants'}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[s.row, { height: z.h, gap: z.gap, opacity: w ? 1 : 0 }]} // hidden until measured, so the pill isn't a frame late
    >
      {run && cell ? (
        <Animated.View
          style={[s.pill, { left: run.start * (cell + z.gap), borderRadius: z.h / 2 }, pill]}
        />
      ) : null}
      {kinds.map((k, i) => (
        <Animated.View key={i} entering={enter && !reduced ? FadeIn.duration(220).delay(staggerDelay(i)) : undefined} style={s.cell}>
          {i === 7 && fill && k === 'cur' ? (
            <>
              <Animated.View style={[StyleSheet.absoluteFill, s.center, ringGone]}><Slot kind="open" z={z} /></Animated.View>
              <Animated.View style={pop}><Slot kind="cur" z={z} /></Animated.View>
            </>
          ) : (
            <Slot kind={k} z={z} />
          )}
        </Animated.View>
      ))}
    </View>
  );
}

function Slot({ kind, z }: { kind: SlotKind; z: (typeof SIZES)['md'] }) {
  const circle = { width: z.circle, height: z.circle, borderRadius: z.circle / 2 };
  if (kind === 'off') return <View style={{ width: z.dot, height: z.dot, borderRadius: z.dot / 2, backgroundColor: colors.surface3 }} />;
  if (kind === 'open') return <View style={[circle, { borderWidth: z.ring, borderStyle: 'dashed', borderColor: colors.text4 }]} />;
  const bg = kind === 'cur' ? colors.accent : kind === 'past' ? colors.accentTint : 'transparent';
  return (
    <View style={[circle, s.center, { backgroundColor: bg }]}>
      <Icon name="check" size={z.icon} color={kind === 'cur' ? colors.onAccent : colors.accentInk} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  pill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.accentTint },
});
