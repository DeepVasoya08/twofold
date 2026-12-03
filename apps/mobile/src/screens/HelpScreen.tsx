import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { supportApi } from '@arcafold/core/api';
import { helpTopic, relatedAnswers, searchAnswers } from '@arcafold/core/support/help';
import type { HelpAnswer, HelpTopicId } from '@arcafold/core/support/help';
import { SUPPORT_STATUS_NAMES, ticketDate } from '@arcafold/core/support/ticket';
import { SUPPORT_TOPIC_NAMES } from '@arcafold/types';
import type { SupportTicketSummary, SupportTopic } from '@arcafold/types';

import { bottomInset } from '../../modules/system-bars';
import { PHONE_ANSWERS, PHONE_MOST_ASKED, PHONE_TOPICS, phoneAnswer } from '../support/help';
import { fonts } from '../theme';
import { Button } from '../ui/kit';
import { Icon } from '../ui/icons';
import { usePalette } from '../ui/theme';
import type { Palette } from '../ui/theme';
import { helpStyles } from './help-styles';
import { TicketScreen } from './TicketScreen';

/** Where Help is up to: its home, one answer, or raising a ticket. */
type HelpView =
  | { kind: 'home' }
  | { kind: 'answer'; id: string }
  | { kind: 'ticket'; topic: SupportTopic; from: string | null };

/**
 * Help (docs/support.md): answers first. A ticket is offered only after an answer didn't
 * help, or a search found none. The same in either space, and open signed out too (from
 * sign-in and unlock), where the email is confirmed with a code before a ticket.
 */
export function HelpScreen({
  signedIn,
  onClose,
  pickFiles,
}: {
  /** Signed in with a session: tickets show here and go from the account's email. */
  signedIn: boolean;
  onClose: () => void;
  /** Opens Android's picker; the library's own wrapper keeps the app from locking meanwhile. */
  pickFiles?: <T>(task: () => Promise<T>) => Promise<T>;
}) {
  const palette = usePalette();
  const [view, setView] = useState<HelpView>({ kind: 'home' });

  const back = useCallback(() => {
    if (view.kind === 'home') onClose();
    else setView({ kind: 'home' });
  }, [view, onClose]);

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => {
      handler.remove();
    };
  }, [back]);

  if (view.kind === 'ticket') {
    return (
      <TicketScreen
        signedIn={signedIn}
        topic={view.topic}
        from={view.from}
        onOpenAnswer={(id) => {
          setView({ kind: 'answer', id });
        }}
        onClose={() => {
          setView({ kind: 'home' });
        }}
        {...(pickFiles && { pickFiles })}
      />
    );
  }

  const answer = view.kind === 'answer' ? phoneAnswer(view.id) : null;
  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <View style={[styles.header, { paddingTop: (StatusBar.currentHeight ?? 24) + 12 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={back}
          hitSlop={8}
          style={[styles.back, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Icon name="back" size={18} color={palette.text} />
        </Pressable>
        <Text style={[styles.title, { color: palette.text }]} accessibilityRole="header">
          {answer ? helpTopic(answer.topic).title : 'Help'}
        </Text>
      </View>
      {answer ? (
        <AnswerView
          // A new answer starts with nothing chosen.
          key={answer.id}
          answer={answer}
          palette={palette}
          onOpen={(id) => {
            setView({ kind: 'answer', id });
          }}
          onRaise={() => {
            setView({
              kind: 'ticket',
              topic: helpTopic(answer.topic).ticketTopic,
              from: answer.id,
            });
          }}
        />
      ) : (
        <HelpHome
          signedIn={signedIn}
          palette={palette}
          onOpen={(id) => {
            setView({ kind: 'answer', id });
          }}
          onRaise={() => {
            setView({ kind: 'ticket', topic: 'other', from: null });
          }}
        />
      )}
    </View>
  );
}

function HelpHome({
  signedIn,
  palette,
  onOpen,
  onRaise,
}: {
  signedIn: boolean;
  palette: Palette;
  onOpen: (id: string) => void;
  onRaise: () => void;
}) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<HelpTopicId | null>(null);
  const results = useMemo(() => searchAnswers(PHONE_ANSWERS, query), [query]);
  const searching = query.trim() !== '';
  const shown = topic
    ? PHONE_ANSWERS.filter((answer) => answer.topic === topic)
    : PHONE_MOST_ASKED.map(phoneAnswer).filter((answer) => answer !== null);

  return (
    <KeyboardAvoidingView style={styles.fill} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View
          style={[styles.search, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Icon name="search" size={18} color={palette.muted} />
          <TextInput
            accessibilityLabel="Search help"
            placeholder="Describe your problem"
            placeholderTextColor={palette.muted}
            value={query}
            onChangeText={setQuery}
            style={[styles.searchInput, { color: palette.text }]}
            returnKeyType="search"
          />
        </View>

        {searching ? (
          results.length > 0 ? (
            <AnswerList answers={results} palette={palette} onOpen={onOpen} />
          ) : (
            <View style={styles.empty}>
              <Text style={[styles.heading, { color: palette.text }]}>No answers match that</Text>
              <Text style={[styles.body, { color: palette.muted }]}>
                Try other words, or browse the topics. If you’re still stuck, we’ll help by email.
              </Text>
              <Button label="Raise a ticket" onPress={onRaise} />
            </View>
          )
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip
                label="Most asked"
                selected={topic === null}
                palette={palette}
                onPress={() => {
                  setTopic(null);
                }}
              />
              {PHONE_TOPICS.map((candidate) => (
                <Chip
                  key={candidate.id}
                  label={candidate.title}
                  selected={topic === candidate.id}
                  palette={palette}
                  onPress={() => {
                    setTopic(candidate.id);
                  }}
                />
              ))}
            </ScrollView>
            <AnswerList answers={shown} palette={palette} onOpen={onOpen} />
            {signedIn ? <YourTickets palette={palette} /> : null}
          </>
        )}
      </ScrollView>
      {searching && results.length === 0 ? null : (
        // Kept at the foot of the screen, above the phone's own back and home buttons.
        <View
          style={[
            styles.stillStuck,
            { borderTopColor: palette.border, paddingBottom: 12 + bottomInset() },
          ]}
        >
          <Text style={[styles.note, { color: palette.muted }]}>
            Still stuck after reading the answers?
          </Text>
          <Pressable accessibilityRole="link" hitSlop={10} onPress={onRaise}>
            <Text style={[styles.note, styles.link, { color: palette.accent }]}>
              Raise a ticket
            </Text>
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function Chip({
  label,
  selected,
  palette,
  onPress,
}: {
  label: string;
  selected: boolean;
  palette: Palette;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: palette.accentWash, borderColor: palette.accent }
          : { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? palette.accent : palette.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function AnswerList({
  answers,
  palette,
  onOpen,
}: {
  answers: readonly HelpAnswer[];
  palette: Palette;
  onOpen: (id: string) => void;
}) {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      {answers.map((answer, index) => (
        <Pressable
          key={answer.id}
          accessibilityRole="button"
          onPress={() => {
            onOpen(answer.id);
          }}
          style={[
            styles.listRow,
            index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.listText, { color: palette.text }]}>{answer.question}</Text>
          <Text style={{ color: palette.muted }}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

function AnswerView({
  answer,
  palette,
  onOpen,
  onRaise,
}: {
  answer: HelpAnswer;
  palette: Palette;
  onOpen: (id: string) => void;
  onRaise: () => void;
}) {
  const [choice, setChoice] = useState<'yes' | 'no' | null>(null);
  const related = relatedAnswers(PHONE_ANSWERS, answer.id);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.question, { color: palette.text }]} accessibilityRole="header">
        {answer.question}
      </Text>
      <Text style={[styles.body, { color: palette.text }]}>{answer.answer}</Text>
      <View style={[styles.feedback, { backgroundColor: palette.surface }]}>
        <View style={styles.feedbackRow}>
          <Text style={[styles.feedbackTitle, { color: palette.text }]}>Did this fix it?</Text>
          <View style={styles.feedbackButtons}>
            {(['yes', 'no'] as const).map((value) => (
              <Chip
                key={value}
                label={value === 'yes' ? 'Yes' : 'No'}
                selected={choice === value}
                palette={palette}
                onPress={() => {
                  setChoice(value);
                }}
              />
            ))}
          </View>
        </View>
        {choice === 'yes' ? (
          <Text style={[styles.note, { color: palette.success }]}>Glad that helped.</Text>
        ) : null}
        {choice === 'no' ? (
          <View style={styles.next}>
            {related.length > 0 ? (
              <>
                <Text style={[styles.note, { color: palette.muted }]}>Try one of these first:</Text>
                {related.map((other) => (
                  <Pressable
                    key={other.id}
                    accessibilityRole="link"
                    onPress={() => {
                      onOpen(other.id);
                    }}
                  >
                    <Text style={[styles.related, { color: palette.accent }]}>
                      {other.question}
                    </Text>
                  </Pressable>
                ))}
              </>
            ) : null}
            <Text style={[styles.note, { color: palette.text }]}>
              Still need help? We’ll reply by email.
            </Text>
            <Button label="Raise a ticket" onPress={onRaise} />
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

/** The account's tickets and where each is up to. */
function YourTickets({ palette }: { palette: Palette }) {
  const [tickets, setTickets] = useState<SupportTicketSummary[] | null>(null);
  useEffect(() => {
    let live = true;
    supportApi.tickets().then(
      (list) => {
        if (live) setTickets(list.tickets);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  if (!tickets || tickets.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: palette.muted }]} accessibilityRole="header">
        Your tickets
      </Text>
      <View
        style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
      >
        {tickets.map((ticket, index) => (
          <View
            key={ticket.number}
            style={[
              styles.ticket,
              index > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.ticketTop}>
              <Text style={[styles.ticketNumber, { color: palette.muted }]}>{ticket.number}</Text>
              <Text
                style={[
                  styles.status,
                  ticket.status === 'open'
                    ? { backgroundColor: palette.accentWash, color: palette.accent }
                    : ticket.status === 'done'
                      ? { backgroundColor: palette.accentSoft, color: palette.success }
                      : { backgroundColor: palette.track, color: palette.muted },
                ]}
              >
                {SUPPORT_STATUS_NAMES[ticket.status]}
              </Text>
            </View>
            <Text style={[styles.listText, { color: palette.text }]}>{ticket.subject}</Text>
            <Text style={[styles.note, { color: palette.muted }]}>
              {SUPPORT_TOPIC_NAMES[ticket.topic]} · {ticketDate(ticket.createdAt)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ...helpStyles,
  fill: { flex: 1 },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 26,
    borderWidth: 1.5,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  chips: { gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  card: { borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  listText: { flex: 1, fontSize: 15, lineHeight: 20 },
  empty: { gap: 12, paddingVertical: 24 },
  heading: { fontSize: 18, fontWeight: '700' },
  question: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  body: { fontSize: 16, lineHeight: 24 },
  note: { fontSize: 14, lineHeight: 20 },
  stillStuck: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 4,
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  link: { fontWeight: '600' },
  feedback: { borderRadius: 20, padding: 16, gap: 12 },
  feedbackRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  feedbackTitle: { fontSize: 15, fontWeight: '700' },
  feedbackButtons: { flexDirection: 'row', gap: 8 },
  next: { gap: 10 },
  related: { fontSize: 15, fontWeight: '600', paddingVertical: 4 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  ticket: { padding: 16, gap: 4 },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticketNumber: { fontSize: 12, fontWeight: '700' },
  status: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    fontSize: 12,
    fontWeight: '700',
  },
});
