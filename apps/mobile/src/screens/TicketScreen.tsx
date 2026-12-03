import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { supportApi } from '@arcafold/core/api';
import { isValidEmail } from '@arcafold/core/password';
import { searchAnswers } from '@arcafold/core/support/help';
import {
  attachmentProblem,
  attachmentTypeOf,
  isAttachmentType,
  toBase64,
} from '@arcafold/core/support/ticket';
import { SUPPORT_LIMITS, SUPPORT_TOPICS, SUPPORT_TOPIC_NAMES } from '@arcafold/types';
import type { SupportAttachment, SupportTicketSummary, SupportTopic } from '@arcafold/types';

import { PhotoPicker } from '../../modules/memory-image';
import type { PickedPhoto } from '../../modules/memory-image';
import { PHONE_ANSWERS, deviceNote } from '../support/help';
import { fonts } from '../theme';
import { Banner, Button, Callout, CheckBox, Field, Note, useSubmit } from '../ui/kit';
import { Icon } from '../ui/icons';
import { usePalette } from '../ui/theme';
import type { Palette } from '../ui/theme';
import { helpStyles } from './help-styles';

interface Confirmed {
  email: string;
  pass: string;
}

const passThrough = <T,>(task: () => Promise<T>) => task();

/**
 * Raising a ticket on the phone: a confirmed email first when signed out, then the form with
 * answers that match its subject, then the ticket's number.
 */
export function TicketScreen({
  signedIn,
  topic,
  from,
  onOpenAnswer,
  onClose,
  pickFiles = passThrough,
}: {
  signedIn: boolean;
  topic: SupportTopic;
  /** The answer that didn't help, left out of the suggestions. */
  from: string | null;
  onOpenAnswer: (id: string) => void;
  onClose: () => void;
  pickFiles?: <T>(task: () => Promise<T>) => Promise<T>;
}) {
  const palette = usePalette();
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [raised, setRaised] = useState<SupportTicketSummary | null>(null);
  const title = raised ? 'Ticket sent' : signedIn || confirmed ? 'Raise a ticket' : 'Get help';
  return (
    <View style={[helpStyles.screen, { backgroundColor: palette.background }]}>
      <View style={[helpStyles.header, { paddingTop: (StatusBar.currentHeight ?? 24) + 12 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onClose}
          hitSlop={8}
          style={[
            helpStyles.back,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Icon name="back" size={18} color={palette.text} />
        </Pressable>
        <Text style={[helpStyles.title, { color: palette.text }]} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {raised ? (
            <Sent ticket={raised} palette={palette} onDone={onClose} />
          ) : signedIn || confirmed ? (
            <TicketForm
              initialTopic={topic}
              from={from}
              confirmed={confirmed}
              palette={palette}
              pickFiles={pickFiles}
              onOpenAnswer={onOpenAnswer}
              onRaised={setRaised}
            />
          ) : (
            <ConfirmEmailStep palette={palette} onConfirmed={setConfirmed} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function ConfirmEmailStep({
  palette,
  onConfirmed,
}: {
  palette: Palette;
  onConfirmed: (confirmed: Confirmed) => void;
}) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const { busy, error, setError, run } = useSubmit();

  if (sentTo) {
    return (
      <>
        <Text style={[styles.body, { color: palette.muted }]}>
          We sent a 6-digit code to {sentTo}. It works for 10 minutes.
        </Text>
        <Field
          label="Code"
          keyboardType="number-pad"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChangeText={(text) => {
            setCode(text);
            setError(null);
          }}
        />
        {error ? <Banner>{error}</Banner> : null}
        <Button
          label="Confirm code"
          busy={busy}
          onPress={() => {
            if (!code.trim()) {
              setError('Enter the 6-digit code from the email.');
              return;
            }
            run(async () => {
              const { pass } = await supportApi.verify(sentTo, code.trim());
              onConfirmed({ email: sentTo, pass });
            });
          }}
        />
      </>
    );
  }
  return (
    <>
      <Text style={[styles.body, { color: palette.muted }]}>
        Can’t sign in? Tell us what’s wrong. We’ll reply to this email, so we check it’s yours
        first.
      </Text>
      <Field
        label="Your email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setError(null);
        }}
      />
      <View style={[styles.info, { backgroundColor: palette.surface }]}>
        <Icon name="lock" size={18} color={palette.muted} />
        <Text style={[styles.infoText, { color: palette.text }]}>
          Support can’t unlock your photos or reset your password. If you’ve lost both, only your
          recovery key can get you back in.
        </Text>
      </View>
      {error ? <Banner>{error}</Banner> : null}
      <Button
        label="Send code"
        busy={busy}
        onPress={() => {
          const address = email.trim();
          if (!isValidEmail(address)) {
            setError('Enter the email we should reply to.');
            return;
          }
          run(async () => {
            await supportApi.sendCode(address);
            setSentTo(address);
          });
        }}
      />
    </>
  );
}

function TicketForm({
  initialTopic,
  from,
  confirmed,
  palette,
  pickFiles,
  onOpenAnswer,
  onRaised,
}: {
  initialTopic: SupportTopic;
  from: string | null;
  confirmed: Confirmed | null;
  palette: Palette;
  pickFiles: <T>(task: () => Promise<T>) => Promise<T>;
  onOpenAnswer: (id: string) => void;
  onRaised: (ticket: SupportTicketSummary) => void;
}) {
  const [topic, setTopic] = useState(initialTopic);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<PickedPhoto[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [includeDevice, setIncludeDevice] = useState(true);
  const { busy, error, setError, run } = useSubmit();

  const suggestions = useMemo(
    () =>
      searchAnswers(PHONE_ANSWERS, subject, 3)
        .filter((answer) => answer.id !== from)
        .slice(0, 2),
    [subject, from],
  );

  const add = (pick: () => Promise<PickedPhoto[]>) => {
    setFileError(null);
    pickFiles(pick).then(
      async (picked) => {
        let next = files;
        for (const file of picked) {
          // Android doesn't always say a file's size up front; its storage does.
          const size = file.size > 0 ? file.size : await PhotoPicker.sizeAsync(file.uri);
          const type = attachmentTypeOf(file);
          const problem = attachmentProblem({ type, size }, next);
          if (problem) {
            setFileError(problem);
            break;
          }
          next = [...next, { ...file, type, size }];
        }
        setFiles(next);
      },
      () => {
        setFileError('The picker couldn’t open. Try again.');
      },
    );
  };

  const send = () => {
    if (!subject.trim() || !message.trim()) {
      setError('Add a subject and tell us what happened.');
      return;
    }
    run(async () => {
      const attachments: SupportAttachment[] = [];
      for (const file of files) {
        if (!isAttachmentType(file.type)) continue;
        const bytes = new Uint8Array(await PhotoPicker.readAsync(file.uri));
        attachments.push({ type: file.type, data: toBase64(bytes) });
      }
      const release = (Platform.constants as { Release?: string }).Release;
      const { ticket } = await supportApi.raise({
        topic,
        subject: subject.trim(),
        message: message.trim(),
        attachments,
        includeDevice,
        appVersion: deviceNote(release),
        ...(confirmed && { email: confirmed.email, pass: confirmed.pass }),
      });
      onRaised(ticket);
    });
  };

  return (
    <>
      <Callout>
        Support can read what you write and attach here. Never include your password or recovery
        key.
      </Callout>
      <View style={styles.group}>
        <Text style={[styles.label, { color: palette.text }]}>Topic</Text>
        <View style={styles.chips}>
          {SUPPORT_TOPICS.map((id) => {
            const selected = id === topic;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  setTopic(id);
                }}
                style={[
                  styles.chip,
                  selected
                    ? { backgroundColor: palette.accentWash, borderColor: palette.accent }
                    : { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Text
                  style={[styles.chipText, { color: selected ? palette.accent : palette.text }]}
                >
                  {SUPPORT_TOPIC_NAMES[id]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Field
        label="Subject"
        maxLength={SUPPORT_LIMITS.subject}
        value={subject}
        onChangeText={(text) => {
          setSubject(text);
          setError(null);
        }}
      />
      {suggestions.length > 0 ? (
        <View style={[styles.suggest, { backgroundColor: palette.surface }]}>
          <Text style={[styles.note, { color: palette.muted }]}>These might answer it:</Text>
          {suggestions.map((answer) => (
            <Pressable
              key={answer.id}
              accessibilityRole="link"
              onPress={() => {
                onOpenAnswer(answer.id);
              }}
            >
              <Text style={[styles.suggestText, { color: palette.accent }]}>{answer.question}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.group}>
        <Text style={[styles.label, { color: palette.text }]}>What happened?</Text>
        <TextInput
          accessibilityLabel="What happened?"
          multiline
          maxLength={SUPPORT_LIMITS.message}
          value={message}
          onChangeText={(text) => {
            setMessage(text);
            setError(null);
          }}
          style={[
            styles.message,
            {
              color: palette.text,
              borderColor: palette.border,
              backgroundColor: palette.background,
            },
          ]}
          textAlignVertical="top"
        />
      </View>
      <View style={styles.group}>
        <Text style={[styles.label, { color: palette.text }]}>Attachments</Text>
        <Note>Up to 3 screenshots or PDFs, 5 MB each. Crop out any private photos first.</Note>
        {files.map((file, index) => (
          <View
            key={`${file.uri}-${String(index)}`}
            style={[styles.file, { borderColor: palette.border }]}
          >
            <Text style={[styles.fileName, { color: palette.text }]} numberOfLines={1}>
              {file.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${file.name}`}
              hitSlop={8}
              onPress={() => {
                setFiles(files.filter((_, at) => at !== index));
                setFileError(null);
              }}
            >
              <Icon name="close" size={16} color={palette.muted} />
            </Pressable>
          </View>
        ))}
        {files.length < SUPPORT_LIMITS.attachments ? (
          <View style={styles.pickers}>
            <Button
              kind="secondary"
              label="Add screenshot"
              onPress={() => {
                add(() => PhotoPicker.pickAsync());
              }}
            />
            <Button
              kind="link"
              label="Add a PDF"
              onPress={() => {
                add(() => PhotoPicker.pickFilesAsync());
              }}
            />
          </View>
        ) : null}
        {fileError ? <Note error>{fileError}</Note> : null}
      </View>
      <CheckBox
        checked={includeDevice}
        label="Include the app and Android version, so we can look into it faster"
        onChange={setIncludeDevice}
      />
      {error ? <Banner>{error}</Banner> : null}
      <Button label="Send ticket" busyLabel="Sending…" busy={busy} onPress={send} />
    </>
  );
}

function Sent({
  ticket,
  palette,
  onDone,
}: {
  ticket: SupportTicketSummary;
  palette: Palette;
  onDone: () => void;
}) {
  return (
    <View style={styles.sent} accessibilityLiveRegion="polite">
      <View style={[styles.tick, { backgroundColor: palette.accentWash }]}>
        <Icon name="check" size={30} color={palette.success} />
      </View>
      <Text style={[styles.number, { color: palette.text, backgroundColor: palette.surface }]}>
        {ticket.number}
      </Text>
      <Text style={[styles.body, styles.centred, { color: palette.muted }]}>
        We emailed you a copy and will reply there, usually within a day. Its status shows in Help
        when you’re signed in.
      </Text>
      <Button label="Done" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  body: { fontSize: 15, lineHeight: 22 },
  centred: { textAlign: 'center' },
  note: { fontSize: 13, lineHeight: 18 },
  info: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 14 },
  infoText: { flex: 1, fontSize: 13, lineHeight: 19 },
  group: { gap: 8 },
  label: { fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  suggest: { borderRadius: 14, padding: 12, gap: 6 },
  suggestText: { fontSize: 14, fontWeight: '600' },
  message: {
    minHeight: 120,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    lineHeight: 21,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 22,
  },
  fileName: { flex: 1, fontSize: 14 },
  pickers: { gap: 4 },
  sent: { alignItems: 'stretch', gap: 16, paddingTop: 48 },
  tick: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    overflow: 'hidden',
    fontFamily: fonts.display,
    fontSize: 16,
  },
});
