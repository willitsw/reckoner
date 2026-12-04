import { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';

import { Text } from '@/components/Themed';
import Colors from '@/constants/Colors';
import { useColorScheme } from '@/components/useColorScheme';
import { processTitle } from '@/src/domain/process-title';
import type { MediaAsset, Process, ProcessId, Step, StepKind } from '@/src/domain/types';
import { getContainer } from '@/src/di/container';
import {
  attachIncludeWithAnalytics,
  createStepWithAnalytics,
} from '@/src/modules/analytics/activation';
import { IncludePicker } from '@/src/modules/process/include-picker';
import { createAndAttachInclude } from '@/src/modules/process/create-and-attach-include';
import { AudioStrip } from '@/src/modules/process/audio-strip';
import { MediaStrip } from '@/src/modules/process/media-strip';
import { positionAfterMove } from '@/src/modules/process/order';

const KINDS: { kind: StepKind; label: string }[] = [
  { kind: 'action', label: 'Action' },
  { kind: 'heading', label: 'Heading' },
  { kind: 'note', label: 'Note' },
];

export default function ProcessDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [process, setProcess] = useState<Process | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [included, setIncluded] = useState<Record<string, Process | null>>({});
  const [pickingStepId, setPickingStepId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [newStep, setNewStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [ready, setReady] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  // react-native-web does not implement onEndEditing; persist on blur via refs
  // so Playwright (and fast blur after typing) does not save a stale value.
  const titleRef = useRef(title);
  const notesRef = useRef(notes);

  const load = useCallback(async () => {
    if (!id) return;
    const repo = getContainer().processes;
    const loaded = await repo.getProcess(id);
    setProcess(loaded);
    const nextTitle = loaded?.title ?? '';
    const nextNotes = loaded?.notes ?? '';
    titleRef.current = nextTitle;
    notesRef.current = nextNotes;
    setTitle(nextTitle);
    setNotes(nextNotes);
    const nextSteps = loaded && !loaded.deletedAt ? await repo.listSteps(loaded.id) : [];
    const childIds = [
      ...new Set(nextSteps.flatMap((step) => (step.childProcessId ? [step.childProcessId] : []))),
    ];
    const children = Object.fromEntries(
      await Promise.all(
        childIds.map(async (childId) => [childId, await repo.getProcess(childId)] as const),
      ),
    );
    setIncluded(children);
    setSteps(nextSteps);
    setMediaAssets(
      loaded && !loaded.deletedAt ? await getContainer().media.listForProcess(loaded.id) : [],
    );
    setHasRun(loaded ? (await getContainer().runs.getInProgressRun(loaded.id)) !== null : false);
    setReady(true);
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }

  if (!ready) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.textSecondary }}>Loading…</Text>
      </View>
    );
  }

  if (!process || process.deletedAt) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.textSecondary }}>This process is not available.</Text>
      </View>
    );
  }

  const archived = process.archivedAt !== null;

  return (
    <View testID="process-screen" style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: processTitle(title) }} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TextInput
          testID="process-title"
          value={title}
          onChangeText={(next) => {
            titleRef.current = next;
            setTitle(next);
          }}
          onBlur={() =>
            void run(() =>
              getContainer().processes.updateProcess(process.id, {
                title: titleRef.current.trim(),
              }),
            )
          }
          placeholder="Untitled"
          placeholderTextColor={colors.textSecondary}
          style={[styles.titleInput, { color: colors.text, borderBottomColor: colors.border }]}
        />
        <TextInput
          testID="process-notes"
          value={notes}
          onChangeText={(next) => {
            notesRef.current = next;
            setNotes(next);
          }}
          onBlur={() =>
            void run(() =>
              getContainer().processes.updateProcess(process.id, {
                notes: notesRef.current,
              }),
            )
          }
          placeholder="Notes for this process"
          placeholderTextColor={colors.textSecondary}
          multiline
          style={[
            styles.notesInput,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        />

        <View style={styles.toolbar}>
          <Pressable
            testID="process-run"
            onPress={() => router.push(`/run/${process.id}`)}
            style={({ pressed }) => [
              styles.tool,
              { backgroundColor: colors.tint, borderColor: colors.tint, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={{ color: '#fff', fontWeight: '600' }}>{hasRun ? 'Resume' : 'Run'}</Text>
          </Pressable>
          {archived ? (
            <Pressable
              testID="process-unarchive"
              onPress={() => void run(() => getContainer().processes.unarchiveProcess(process.id))}
              style={({ pressed }) => [
                styles.tool,
                { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>Unarchive</Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                testID="process-pin"
                onPress={() =>
                  void run(() =>
                    process.pinnedAt
                      ? getContainer().processes.unpinProcess(process.id)
                      : getContainer().processes.pinProcess(process.id),
                  )
                }
                style={({ pressed }) => [
                  styles.tool,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>
                  {process.pinnedAt ? 'Unpin' : 'Pin'}
                </Text>
              </Pressable>
              <Pressable
                testID="process-archive"
                onPress={() => void run(() => getContainer().processes.archiveProcess(process.id))}
                style={({ pressed }) => [
                  styles.tool,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Archive</Text>
              </Pressable>
              <Pressable
                testID="process-publish"
                onPress={() =>
                  router.push({ pathname: '/publish/[id]', params: { id: process.id } })
                }
                style={({ pressed }) => [
                  styles.tool,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Publish</Text>
              </Pressable>
            </>
          )}
        </View>

        {archived ? (
          <Text
            testID="process-archived-banner"
            style={[styles.section, { color: colors.textSecondary }]}>
            Archived. It stays out of the library until you unarchive it.
          </Text>
        ) : null}
        <Text
          testID="process-dismiss-keyboard"
          style={[styles.section, { color: colors.textSecondary }]}>
          Actions can be checked off. Headings and notes cannot. Optional actions do not block
          completion. An action can include another process.
        </Text>

        <MediaStrip
          processId={process.id}
          stepId={null}
          assets={mediaAssets.filter((asset) => asset.stepId === null)}
          onChanged={load}
          onError={setError}
          disabled={archived}
        />
        <AudioStrip
          processId={process.id}
          stepId={null}
          assets={mediaAssets.filter((asset) => asset.stepId === null)}
          onChanged={load}
          onError={setError}
          disabled={archived}
        />

        {steps.length === 0 ? (
          <Text
            testID="process-empty-steps"
            style={[styles.section, { color: colors.textSecondary }]}>
            No steps yet. Add the actions you check off each time — pack, set up, tune.
          </Text>
        ) : null}

        {steps.map((step, index) => (
          <StepCard
            key={step.id}
            step={step}
            index={index}
            total={steps.length}
            media={mediaAssets.filter((asset) => asset.stepId === step.id)}
            onChange={(patch) => void run(() => getContainer().processes.updateStep(step.id, patch))}
            onMove={(toIndex) =>
              void run(async () => {
                const position = positionAfterMove(steps, step.id, toIndex);
                await getContainer().processes.updateStep(step.id, { position });
              })
            }
            onDelete={() => void run(() => getContainer().processes.deleteStep(step.id))}
            onMediaChanged={load}
            onMediaError={setError}
            mediaDisabled={archived}
            included={step.childProcessId ? (included[step.childProcessId] ?? null) : undefined}
            onOpenInclude={(childId) => router.push(`/process/${childId}`)}
            onInclude={() => setPickingStepId(step.id)}
            onRemoveInclude={() =>
              void run(() =>
                getContainer().processes.updateStep(step.id, { childProcessId: null }),
              )
            }
          />
        ))}

        <View style={styles.addRow}>
          <TextInput
            testID="process-new-step"
            value={newStep}
            onChangeText={setNewStep}
            placeholder="New step"
            placeholderTextColor={colors.textSecondary}
            style={[
              styles.stepInput,
              { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
            ]}
            onSubmitEditing={() => {
              const body = newStep.trim();
              if (!body) return;
              setNewStep('');
              void run(() => {
                const { processes, analytics } = getContainer();
                return createStepWithAnalytics(analytics, processes, {
                  processId: process.id,
                  body,
                });
              });
            }}
            returnKeyType="done"
          />
          <Pressable
            testID="process-add-step"
            onPress={() => {
              const body = newStep.trim();
              if (!body) return;
              setNewStep('');
              void run(() => {
                const { processes, analytics } = getContainer();
                return createStepWithAnalytics(analytics, processes, {
                  processId: process.id,
                  body,
                });
              });
            }}
            style={({ pressed }) => [
              styles.addButton,
              { backgroundColor: colors.tint, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.addLabel}>Add</Text>
          </Pressable>
        </View>

        {error ? (
          <Text testID="process-error" style={[styles.error, { color: colors.danger }]}>
            {error}
          </Text>
        ) : null}

        <View style={styles.deleteBlock}>
          {confirmingDelete ? (
            <Text style={{ color: colors.textSecondary, lineHeight: 20 }}>
              Delete “{processTitle(process.title)}”? It leaves your library. This cannot be undone
              from the app yet.
            </Text>
          ) : null}
          <View style={styles.toolbar}>
            {confirmingDelete ? (
              <Pressable
                testID="process-delete-cancel"
                onPress={() => setConfirmingDelete(false)}
                style={({ pressed }) => [
                  styles.tool,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
            ) : null}
            <Pressable
              testID={confirmingDelete ? 'process-delete-confirm' : 'process-delete'}
              onPress={() => {
                if (!confirmingDelete) {
                  setConfirmingDelete(true);
                  return;
                }
                void run(async () => {
                  await getContainer().processes.deleteProcess(process.id);
                  router.back();
                });
              }}
              style={({ pressed }) => [
                styles.tool,
                { borderColor: colors.danger, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Text style={{ color: colors.danger, fontWeight: '600' }}>
                {confirmingDelete ? 'Delete process' : 'Delete'}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
      {pickingStepId ? (
        <IncludePicker
          parentId={process.id}
          onClose={() => setPickingStepId(null)}
          onSelect={async (childId) => {
            const { processes, analytics } = getContainer();
            await attachIncludeWithAnalytics(analytics, processes, {
              ownerId: process.ownerId,
              stepId: pickingStepId,
              childProcessId: childId,
            });
            setPickingStepId(null);
            await load();
          }}
          onCreate={async () => {
            const { processes, entitlements, analytics } = getContainer();
            const created = await createAndAttachInclude(
              entitlements,
              processes,
              {
                ownerId: process.ownerId,
                stepId: pickingStepId,
              },
              analytics,
            );
            setPickingStepId(null);
            router.push(`/process/${created.id}`);
          }}
        />
      ) : null}
    </View>
  );
}

function StepCard({
  step,
  index,
  total,
  media,
  mediaDisabled,
  included,
  onChange,
  onMove,
  onDelete,
  onMediaChanged,
  onMediaError,
  onOpenInclude,
  onInclude,
  onRemoveInclude,
}: {
  step: Step;
  index: number;
  total: number;
  media: MediaAsset[];
  mediaDisabled: boolean;
  /** Undefined when this step does not include. Null when the child cannot be loaded. */
  included?: Process | null;
  onChange: (patch: Partial<Pick<Step, 'body' | 'notes' | 'kind' | 'optional' | 'url'>>) => void;
  onMove: (toIndex: number) => void;
  onDelete: () => void;
  onMediaChanged: () => Promise<void> | void;
  onMediaError: (message: string) => void;
  onOpenInclude: (childId: ProcessId) => void;
  onInclude: () => void;
  onRemoveInclude: () => void;
}) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [body, setBody] = useState(step.body);
  const [notes, setNotes] = useState(step.notes);
  const [url, setUrl] = useState(step.url ?? '');
  const bodyRef = useRef(body);
  const notesRef = useRef(notes);
  const urlRef = useRef(url);
  bodyRef.current = body;
  notesRef.current = notes;
  urlRef.current = url;

  return (
    <View
      testID={`step-card-${step.id}`}
      style={[styles.stepCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.kindRow}>
        {KINDS.map((option) => {
          const selected = step.kind === option.kind;
          return (
            <Pressable
              key={option.kind}
              testID={`step-kind-${step.id}-${option.kind}`}
              accessibilityState={{ selected }}
              onPress={() => onChange({ kind: option.kind })}
              style={[
                styles.kind,
                {
                  borderColor: selected ? colors.tint : colors.border,
                  backgroundColor: selected ? colors.background : 'transparent',
                },
              ]}>
              <Text style={{ color: selected ? colors.tint : colors.textSecondary, fontWeight: '600' }}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        testID={`step-body-${step.id}`}
        value={body}
        onChangeText={(next) => {
          bodyRef.current = next;
          setBody(next);
        }}
        onBlur={() => onChange({ body: bodyRef.current })}
        placeholder={step.kind === 'heading' ? 'Heading' : step.kind === 'note' ? 'Note' : 'Step'}
        placeholderTextColor={colors.textSecondary}
        style={[styles.bodyInput, { color: colors.text, borderBottomColor: colors.border }]}
      />
      <TextInput
        testID={`step-notes-${step.id}`}
        value={notes}
        onChangeText={(next) => {
          notesRef.current = next;
          setNotes(next);
        }}
        onBlur={() => onChange({ notes: notesRef.current })}
        placeholder="Notes"
        placeholderTextColor={colors.textSecondary}
        style={[styles.field, { color: colors.text, borderColor: colors.border }]}
      />
      <TextInput
        testID={`step-url-${step.id}`}
        value={url}
        onChangeText={(next) => {
          urlRef.current = next;
          setUrl(next);
        }}
        onBlur={() => onChange({ url: urlRef.current })}
        placeholder="Link (https://)"
        placeholderTextColor={colors.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={[styles.field, { color: colors.text, borderColor: colors.border }]}
      />

      {step.kind === 'action' ? (
        <IncludeRow
          included={step.childProcessId ? included : undefined}
          onOpen={
            step.childProcessId && included && !included.deletedAt
              ? () => onOpenInclude(step.childProcessId as ProcessId)
              : undefined
          }
          onInclude={onInclude}
          onRemove={onRemoveInclude}
        />
      ) : null}

      <MediaStrip
        processId={step.processId}
        stepId={step.id}
        assets={media}
        onChanged={onMediaChanged}
        onError={onMediaError}
        disabled={mediaDisabled}
      />
      <AudioStrip
        processId={step.processId}
        stepId={step.id}
        assets={media}
        onChanged={onMediaChanged}
        onError={onMediaError}
        disabled={mediaDisabled}
      />

      <View style={styles.stepActions}>
        {step.kind === 'action' ? (
          <Pressable
            testID={`step-optional-${step.id}`}
            onPress={() => onChange({ optional: !step.optional })}>
            <Text style={{ color: colors.tint, fontWeight: '600' }}>
              {step.optional ? 'Optional' : 'Required'}
            </Text>
          </Pressable>
        ) : (
          <View />
        )}
        <View style={styles.stepActions}>
          <Pressable
            testID={`step-up-${step.id}`}
            disabled={index === 0}
            onPress={() => onMove(index - 1)}>
            <Text style={{ color: index === 0 ? colors.border : colors.textSecondary, fontWeight: '600' }}>
              Up
            </Text>
          </Pressable>
          <Pressable
            testID={`step-down-${step.id}`}
            disabled={index === total - 1}
            onPress={() => onMove(index + 1)}>
            <Text
              style={{
                color: index === total - 1 ? colors.border : colors.textSecondary,
                fontWeight: '600',
              }}>
              Down
            </Text>
          </Pressable>
          <Pressable testID={`step-remove-${step.id}`} onPress={onDelete}>
            <Text style={{ color: colors.danger, fontWeight: '600' }}>Remove</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function IncludeRow({
  included,
  onOpen,
  onInclude,
  onRemove,
}: {
  included?: Process | null;
  onOpen?: () => void;
  onInclude: () => void;
  onRemove: () => void;
}) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];

  if (included === undefined) {
    return (
      <Pressable testID="step-include" onPress={onInclude}>
        <Text style={{ color: colors.tint, fontWeight: '600' }}>Include a process</Text>
      </Pressable>
    );
  }

  const unavailable = !included || included.deletedAt !== null;

  return (
    <View testID="step-include-block" style={styles.includeBlock}>
      {unavailable ? (
        <Text style={{ color: colors.textSecondary }}>This process is not available.</Text>
      ) : (
        <Pressable testID="step-include-open" onPress={onOpen} disabled={!onOpen}>
          <Text style={{ color: colors.tint, fontWeight: '600' }}>
            Includes {processTitle(included.title)}
          </Text>
          {included.archivedAt ? (
            <Text style={{ color: colors.textSecondary, marginTop: 2 }}>Archived</Text>
          ) : null}
        </Pressable>
      )}
      <View style={styles.stepActions}>
        {unavailable ? null : (
          <Pressable testID="step-include-change" onPress={onInclude}>
            <Text style={{ color: colors.tint, fontWeight: '600' }}>Change</Text>
          </Pressable>
        )}
        <Pressable testID="step-include-remove" onPress={onRemove}>
          <Text style={{ color: colors.danger, fontWeight: '600' }}>Remove</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  titleInput: {
    fontSize: 24,
    fontWeight: '700',
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tool: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  section: { fontSize: 14, lineHeight: 20 },
  stepCard: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  kindRow: { flexDirection: 'row', gap: 8 },
  kind: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  bodyInput: { fontSize: 16, borderBottomWidth: 1, paddingVertical: 6 },
  field: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  includeBlock: { gap: 6 },
  stepActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  addRow: { flexDirection: 'row', gap: 8 },
  stepInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  addButton: { borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  addLabel: { color: '#fff', fontWeight: '600' },
  error: { fontSize: 14, lineHeight: 20 },
  deleteBlock: { gap: 8, marginTop: 12 },
});
