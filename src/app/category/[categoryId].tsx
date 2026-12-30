import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getMyEntries, getTournamentTeams, registerEntry, type MyEntry, type SkillLevel } from '@/api/tournaments';
import { serverMessage } from '@/api/unwrap';
import { EntryForm } from '@/components/tournament/EntryForm';
import { EntryStatus } from '@/components/tournament/EntryStatus';
import { FooterBar, TopBar } from '@/components/ui/Bars';
import { Button } from '@/components/ui/Button';
import { InlineError } from '@/components/ui/InlineError';
import { Skeleton } from '@/components/ui/Skeleton';
import { colors, font, space } from '@/constants/theme';
import { entryBlocker, entryProfile, profileGap } from '@/lib/entryView';
import { goBack } from '@/lib/nav';
import { isFree } from '@/lib/tournamentView';
import { useTournament } from '@/lib/useTournament';
import { useAppSelector } from '@/store/hooks';

// entryBlocker's answers that change the footer rather than sit under Register.
const LOGIN = 'Log in to register';
const CLOSED = 'Entries are closed';
// The app takes no payment (decided 2026-12-29): paid entries are made outside
// it, on the organiser's web form or, without one, through the organiser. The
// server refuses a paid entry without a payment.
const ORGANISER = 'Entries for this category are taken by the organiser, outside the app.';

export default function CategoryScreen() {
  const { categoryId, tournamentId } = useLocalSearchParams<{ categoryId: string; tournamentId?: string }>();
  const router = useRouter();
  if (!tournamentId) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <TopBar title="" onBack={() => goBack(router)} />
        <Text style={s.lost}>Couldn't open this category</Text>
      </SafeAreaView>
    );
  }
  return <Category categoryId={categoryId} tournamentId={tournamentId} />;
}

function Category({ categoryId, tournamentId }: { categoryId: string; tournamentId: string }) {
  const router = useRouter();
  const user = useAppSelector((st) => st.auth.user);
  const { data, error, reload } = useTournament(tournamentId);
  const [skill, setSkill] = useState<SkillLevel | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);
  const [fresh, setFresh] = useState<MyEntry[]>([]);
  const [entriesError, setEntriesError] = useState(false);
  const [teamName, setTeamName] = useState<string>();

  const back = () => goBack(router);
  const loadMine = async () => (await getMyEntries()).filter((e) => e.tournamentId === tournamentId);

  const showEntered = async () => {
    setEntered(true);
    setEntriesError(false);
    try {
      setFresh(await loadMine());
    } catch {
      setEntriesError(true);
    }
  };

  // Withdrawn counts: the server keeps that registration, so it refuses a new one.
  const myEntry = [...(data?.mine ?? []), ...fresh].find((e) => e.categoryId === categoryId);
  const teamId = myEntry?.teamId;
  useEffect(() => {
    if (!teamId) return;
    let live = true;
    getTournamentTeams(tournamentId).then((ts) => live && setTeamName(ts.find((t) => t._id === teamId)?.name), () => {});
    return () => { live = false; };
  }, [teamId, tournamentId]);

  const register = async () => {
    if (!user || !skill) return;
    setBusy(true);
    setRefusal(null);
    try {
      await registerEntry({ tournamentId, categoryId, profile: entryProfile(user, skill, new Date()) });
    } catch (e) {
      setRefusal(serverMessage(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    await showEntered();
  };

  const c = data?.categories.find((x) => x._id === categoryId);
  const top = <TopBar title={c?.name ?? ''} sub={data?.tournament.name} onBack={back} />;

  if (!data || !c) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        {top}
        {data || error ? (
          <InlineError what={data ? "Couldn't find this category." : "Couldn't load this category."} onRetry={reload} />
        ) : (
          <View style={s.skeletons}>
            <Skeleton style={{ height: 120 }} />
            <Skeleton style={{ height: 180 }} />
            <Skeleton style={{ height: 76, borderRadius: 18 }} />
          </View>
        )}
      </SafeAreaView>
    );
  }

  const t = data.tournament;
  const hasTeams = (t.teamsCount ?? 0) > 0;
  const free = isFree(c);

  if (myEntry || entered) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        {top}
        {entriesError && !myEntry ? <InlineError what="Couldn't load your entry." onRetry={showEntered} /> : null}
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {myEntry ? (
            <EntryStatus entry={myEntry} hasTeams={hasTeams} paid={!free} teamName={teamName} />
          ) : !entriesError ? (
            <Skeleton style={{ height: 200, marginTop: 44 }} />
          ) : null}
        </ScrollView>
        <FooterBar>
          {/* Back to 2a if it is under this screen, else replace this one with it (opened from Profile). */}
          <Button
            label="Back to tournament" variant="secondary" style={s.grow}
            onPress={() => router.dismissTo({ pathname: '/tournament/[id]', params: { id: tournamentId } })}
          />
        </FooterBar>
      </SafeAreaView>
    );
  }

  const now = new Date();
  const blocker = entryBlocker(c, t, user, now);
  // A paid category takes no entry here, so it shows no entry card or skill choice.
  const canEnter = free && blocker !== CLOSED;
  // A missing-profile blocker shows on the entry card, next to Edit profile, not under Register.
  const note = user && blocker === profileGap(user) ? blocker : null;

  let footer: React.ReactNode;
  if (blocker === CLOSED) {
    footer = <Text style={s.closed}>{CLOSED}</Text>;
  } else if (!free) {
    const url = c.registrationFormUrl;
    footer = url
      ? <Button label="Register on the web" onPress={() => { Linking.openURL(url).catch(() => undefined); }} />
      : <Text style={s.closed}>{ORGANISER}</Text>;
  } else if (blocker === LOGIN) {
    footer = <Button label={LOGIN} onPress={() => router.push('/(auth)/login')} />;
  } else {
    footer = (
      <>
        <Button label="Register" busy={busy} busyLabel="Registering" disabled={!!blocker || !skill} onPress={register} />
        {blocker && blocker !== note ? <Text style={s.reason}>{blocker}</Text> : null}
      </>
    );
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {top}
      {error ? <InlineError what="Couldn't refresh this category." onRetry={reload} /> : null}
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <EntryForm
          category={c}
          teamsCount={t.teamsCount ?? 0}
          user={canEnter ? user : null}
          note={note}
          now={now}
          skill={skill}
          onSkill={canEnter ? setSkill : undefined}
          onEditProfile={() => router.push('/profile/edit')}
        />
      </ScrollView>
      {refusal ? <Text style={s.refusal}>{refusal}</Text> : null}
      <FooterBar><View style={s.grow}>{footer}</View></FooterBar>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: space.gutter, paddingBottom: 32 },
  skeletons: { padding: space.gutter, gap: 14 },
  lost: { marginTop: 16, marginHorizontal: space.gutter, fontFamily: font.regular, fontSize: 13, color: colors.error },
  grow: { flex: 1, gap: 8 },
  closed: { paddingVertical: 18, textAlign: 'center', fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.text3 },
  reason: { textAlign: 'center', fontFamily: font.regular, fontSize: 12, color: colors.text3 },
  refusal: { marginHorizontal: space.gutter, marginTop: 12, fontFamily: font.regular, fontSize: 13, color: colors.error },
});
