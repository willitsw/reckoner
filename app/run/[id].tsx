import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { getContainer } from '@/src/di/container';
import { processTitle } from '@/src/domain/process-title';
import {
  expandRun,
  isRunComplete,
  isSatisfied,
  type RunNode,
  requiredProgress,
} from '@/src/domain/run';
import type { MediaAsset, Process, ProcessId, Run, Step } from '@/src/domain/types';
import {
  checkRunStepWithAnalytics,
  openRunWithAnalytics,
} from '@/src/modules/analytics/activation';
import { useSession } from '@/src/modules/auth/session-context';
import { DefinitionAudioView } from '@/src/modules/process/audio-strip';
import { filterPendingMediaForTarget } from '@/src/modules/process/filter-pending-media';
import { groupDefinitionMedia } from '@/src/modules/process/group-definition-media';
import { DefinitionMediaView } from '@/src/modules/process/media-strip';
import { definitionAudio, definitionImages } from '@/src/modules/process/split-definition-media';
import type { PendingMediaUpload } from '@/src/ports/media-upload-queue';

export default function RunScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useSession();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [process, setProcess] = useState<Process | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [nodes, setNodes] = useState<RunNode[]>([]);
  const [mediaByProcess, setMediaByProcess] = useState<Map<ProcessId, MediaAsset[]>>(new Map());
  const [pendingUploads, setPendingUploads] = useState<PendingMediaUpload[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const repo = getContainer().processes;
    const mediaRepo = getContainer().media;
    const loaded = await repo.getProcess(id);
    setProcess(loaded);
    if (!loaded || loaded.deletedAt) {
      setRun(null);
      setNodes([]);
      setMediaByProcess(new Map());
      setPendingUploads([]);
      setChecked(new Set());
      setReady(true);
      return;
    }

    const processes = new Map<string, Process>();
    const stepsByProcess = new Map<string, Step[]>();
    const nextMedia = new Map<ProcessId, MediaAsset[]>();
    const queue = [loaded.id];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const processId = queue.shift();
      if (!processId || seen.has(processId)) continue;
      seen.add(processId);
      const current = processId === loaded.id ? loaded : await repo.getProcess(processId);
      if (current) processes.set(processId, current);
      if (!current || current.deletedAt) continue;
      const steps = await repo.listSteps(processId);
      stepsByProcess.set(processId, steps);
      nextMedia.set(processId, await mediaRepo.listForProcess(processId));
      for (const step of steps) {
        if (step.childProcessId) queue.push(step.childProcessId);
      }
    }

    const { runs, analytics, activationLedger } = getContainer();
    const opened = session
      ? await openRunWithAnalytics(analytics, activationLedger, runs, {
          processId: loaded.id,
          ownerId: session.user.id,
        })
      : await runs.openRun(loaded.id);
    const checks = await runs.listChecks(opened.id);
    let pending: PendingMediaUpload[] = [];
    try {
      pending = await getContainer().mediaUploadQueue.listPending();
    } catch {
      pending = [];
    }
    setRun(opened);
    setNodes(expandRun({ processId: loaded.id, processes, stepsByProcess }));
    setMediaByProcess(nextMedia);
    setPendingUploads(pending);
    setChecked(new Set(checks.map((check) => check.occurrencePath)));
    setReady(true);
  }, [id, session]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function runAction(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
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

  const progress = requiredProgress(nodes, checked);
  const complete = isRunComplete(nodes, checked);
  const rootGrouped = groupDefinitionMedia(mediaByProcess.get(process.id) ?? []);
  const processCover = rootGrouped.cover;
  const processImages = definitionImages(rootGrouped.processLevel).filter(
    (asset) => asset.id !== processCover?.id,
  );
  const processAudio = definitionAudio(rootGrouped.processLevel);
  const processPending = filterPendingMediaForTarget(pendingUploads, process.id, null);

  return (
    <View testID="run-screen" style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: processTitle(process.title) }} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {processCover ? (
          <DefinitionMediaView assets={[processCover]} testID="run-process-cover" coverOnly />
        ) : null}
        {process.notes.trim() ? (
          <Text style={[styles.notes, { color: colors.textSecondary }]}>{process.notes}</Text>
        ) : null}
        <DefinitionMediaView
          assets={processImages}
          pending={processPending}
          testID="run-process-media"
        />
        <DefinitionAudioView assets={processAudio} testID="run-process-audio" />
        {progress.total > 0 ? (
          <Text
            testID="run-progress"
            style={[styles.progress, { color: complete ? colors.tint : colors.textSecondary }]}
          >
            {progress.done} of {progress.total}
          </Text>
        ) : null}

        {complete ? (
          <Pressable
            testID="run-done"
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.done,
              { backgroundColor: colors.tint, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={styles.doneLabel}>Done</Text>
          </Pressable>
        ) : null}

        {nodes.length === 0 ? (
          <Text testID="run-empty" style={{ color: colors.textSecondary }}>
            Nothing to check yet — add steps on the process first (pack-out, setup, tune-up).
          </Text>
        ) : (
          <RunNodes
            nodes={nodes}
            depth={0}
            checked={checked}
            mediaByProcess={mediaByProcess}
            pendingUploads={pendingUploads}
            onToggle={(node) =>
              void runAction(async () => {
                if (!run) return;
                const explicit = checked.has(node.path);
                if (explicit) {
                  await getContainer().runs.uncheck(run.id, node.path);
                  setChecked((current) => {
                    const next = new Set(current);
                    next.delete(node.path);
                    return next;
                  });
                  return;
                }
                if (!node.step.optional && isSatisfied(node, checked)) return;
                const { runs, analytics, activationLedger } = getContainer();
                const previouslyChecked = checked;
                const alreadyComplete = isRunComplete(nodes, previouslyChecked);
                if (session) {
                  await checkRunStepWithAnalytics(analytics, activationLedger, runs, {
                    userId: session.user.id,
                    runId: run.id,
                    processId: process.id,
                    stepId: node.step.id,
                    occurrencePath: node.path,
                    nodes,
                    previouslyChecked,
                    alreadyComplete,
                  });
                } else {
                  await runs.check(run.id, node.step.id, node.path);
                }
                setChecked((current) => new Set(current).add(node.path));
              })
            }
          />
        )}

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {checked.size > 0 ? (
          <View style={styles.reset}>
            {confirmingReset ? (
              <Text
                testID="run-start-again-confirm-copy"
                style={{ color: colors.textSecondary, lineHeight: 20 }}
              >
                Start again? Checks on this run will be cleared.
              </Text>
            ) : null}
            <View style={styles.toolbar}>
              {confirmingReset ? (
                <Pressable
                  testID="run-start-again-cancel"
                  onPress={() => setConfirmingReset(false)}
                  style={({ pressed }) => [
                    styles.tool,
                    { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text style={{ color: colors.text, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
              ) : null}
              <Pressable
                testID="run-start-again"
                onPress={() => {
                  if (!confirmingReset) {
                    setConfirmingReset(true);
                    return;
                  }
                  void runAction(async () => {
                    if (!process) return;
                    const next = await getContainer().runs.startAgain(process.id);
                    setRun(next);
                    setChecked(new Set());
                    setConfirmingReset(false);
                  });
                }}
                style={({ pressed }) => [
                  styles.tool,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={{ color: colors.text, fontWeight: '600' }}>Start again</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function RunNodes({
  nodes,
  depth,
  checked,
  mediaByProcess,
  pendingUploads,
  onToggle,
}: {
  nodes: RunNode[];
  depth: number;
  checked: Set<string>;
  mediaByProcess: Map<ProcessId, MediaAsset[]>;
  pendingUploads: PendingMediaUpload[];
  onToggle: (node: RunNode) => void;
}) {
  return (
    <View style={{ gap: 8, marginLeft: depth === 0 ? 0 : 16 }}>
      {nodes.map((node) => (
        <RunRow
          key={node.path}
          node={node}
          depth={depth}
          checked={checked}
          mediaByProcess={mediaByProcess}
          pendingUploads={pendingUploads}
          onToggle={onToggle}
        />
      ))}
    </View>
  );
}

function RunRow({
  node,
  depth,
  checked,
  mediaByProcess,
  pendingUploads,
  onToggle,
}: {
  node: RunNode;
  depth: number;
  checked: Set<string>;
  mediaByProcess: Map<ProcessId, MediaAsset[]>;
  pendingUploads: PendingMediaUpload[];
  onToggle: (node: RunNode) => void;
}) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const action = node.step.kind === 'action';
  const explicit = checked.has(node.path);
  const boxOn = action && (node.step.optional ? explicit : isSatisfied(node, checked));
  const stepMedia =
    groupDefinitionMedia(mediaByProcess.get(node.step.processId) ?? []).byStepId.get(
      node.step.id,
    ) ?? [];
  const stepImages = definitionImages(stepMedia);
  const stepAudio = definitionAudio(stepMedia);
  const stepPending = filterPendingMediaForTarget(
    pendingUploads,
    node.step.processId,
    node.step.id,
  );
  const hasStepMedia = stepImages.length > 0 || stepAudio.length > 0 || stepPending.length > 0;
  const stepMediaStrip = hasStepMedia ? (
    <>
      <DefinitionMediaView
        assets={stepImages}
        pending={stepPending}
        testID={`run-step-media-${node.path}`}
      />
      <DefinitionAudioView assets={stepAudio} testID={`run-step-audio-${node.path}`} />
    </>
  ) : null;

  return (
    <View style={styles.node}>
      {node.step.kind === 'heading' ? (
        <Text style={[styles.heading, { color: colors.text }]}>{node.step.body || 'Heading'}</Text>
      ) : node.step.kind === 'note' ? (
        <Text style={[styles.note, { color: colors.textSecondary }]}>{node.step.body}</Text>
      ) : (
        <View style={styles.node}>
          <Pressable
            testID={`run-check-${node.path}`}
            onPress={() => onToggle(node)}
            accessibilityRole="checkbox"
            accessibilityLabel={nodeLabel(node)}
            accessibilityState={{ checked: boxOn }}
            style={styles.action}
          >
            <View
              style={[
                styles.box,
                {
                  borderColor: boxOn ? colors.tint : colors.border,
                  backgroundColor: boxOn ? colors.tint : 'transparent',
                },
              ]}
            >
              {boxOn ? <Text style={styles.mark}>✓</Text> : null}
            </View>
            <Text style={{ color: colors.text, fontSize: 16, lineHeight: 22, flex: 1 }}>
              {nodeLabel(node)}
            </Text>
          </Pressable>
          {node.step.optional ||
          (node.include && !node.include.unavailable && node.step.body.trim()) ||
          node.include?.unavailable ||
          node.include?.truncated ||
          node.step.notes.trim() ||
          node.step.url ||
          hasStepMedia ? (
            <View style={styles.detail}>
              {node.step.optional ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>Optional</Text>
              ) : null}
              {node.include && !node.include.unavailable && node.step.body.trim() ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  Includes {processTitle(node.include.process?.title ?? '')}
                </Text>
              ) : null}
              {node.include?.unavailable ? (
                <Text
                  testID={`run-include-unavailable-${node.path}`}
                  style={{ color: colors.textSecondary, fontSize: 13 }}
                >
                  Not available
                </Text>
              ) : null}
              {node.include?.truncated ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  Too deeply nested to show.
                </Text>
              ) : null}
              {node.step.notes.trim() ? (
                <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 20 }}>
                  {node.step.notes}
                </Text>
              ) : null}
              {node.step.url ? (
                <Pressable onPress={() => void Linking.openURL(node.step.url as string)}>
                  <Text style={{ color: colors.tint, fontSize: 14 }}>{node.step.url}</Text>
                </Pressable>
              ) : null}
              {stepMediaStrip}
            </View>
          ) : null}
        </View>
      )}
      {node.step.kind !== 'action' && node.step.notes.trim() ? (
        <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 20 }}>
          {node.step.notes}
        </Text>
      ) : null}
      {node.step.kind !== 'action' ? stepMediaStrip : null}

      {node.include && !node.include.unavailable && !node.include.truncated ? (
        <RunNodes
          nodes={node.include.nodes}
          depth={depth + 1}
          checked={checked}
          mediaByProcess={mediaByProcess}
          pendingUploads={pendingUploads}
          onToggle={onToggle}
        />
      ) : null}
    </View>
  );
}

function nodeLabel(node: RunNode): string {
  const body = node.step.body.trim();
  if (body) return body;
  if (node.include?.process) return processTitle(node.include.process.title);
  return 'Included process';
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20 },
  scroll: { gap: 12, paddingBottom: 40 },
  notes: { fontSize: 15, lineHeight: 22 },
  progress: { fontSize: 14, fontWeight: '600' },
  done: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  doneLabel: { color: '#fff', fontSize: 16, fontWeight: '600' },
  node: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '700' },
  note: { fontSize: 15, lineHeight: 22 },
  action: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  detail: { marginLeft: 34, gap: 4 },
  box: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 6,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { color: '#fff', fontSize: 14, fontWeight: '700', lineHeight: 16 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tool: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  reset: { gap: 8, marginTop: 12 },
  error: { fontSize: 14, lineHeight: 20 },
});
