import { useCallback, useMemo, useState } from 'react';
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
import type { Process } from '@/src/domain/types';
import { getContainer } from '@/src/di/container';
import {
  buildPublishConfirmation,
  isTemplateCategory,
  PUBLISHABLE_TEMPLATE_CATEGORIES,
  suggestTemplateSlug,
  TEMPLATE_CATEGORY_LABELS,
  type PublishConfirmationPreview,
} from '@/src/modules/shared-template/publish-confirmation';
import type {
  PublicSharedTemplate,
  TemplateCategory,
} from '@/src/ports/shared-template';

export default function PublishConfirmationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];

  const [process, setProcess] = useState<Process | null>(null);
  const [preview, setPreview] = useState<PublishConfirmationPreview | null>(null);
  const [published, setPublished] = useState<PublicSharedTemplate | null>(null);
  const [category, setCategory] = useState<TemplateCategory>('photography');
  const [slug, setSlug] = useState('');
  const [attributionName, setAttributionName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [confirmingUnpublish, setConfirmingUnpublish] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    const { processes, sharedTemplate, account, auth } = getContainer();
    const session = await auth.getSession();
    const userId = session?.user.id;
    if (!userId) {
      setProcess(null);
      setPreview(null);
      setPublished(null);
      setReady(true);
      return;
    }

    const loaded = await processes.getProcess(id);
    setProcess(loaded);
    if (!loaded || loaded.deletedAt || loaded.ownerId !== userId) {
      setPreview(null);
      setPublished(null);
      setReady(true);
      return;
    }

    const [nextPreview, existing, accountRow] = await Promise.all([
      buildPublishConfirmation(processes, {
        processId: loaded.id,
        publisherUserId: userId,
      }),
      sharedTemplate.getBySourceProcess(loaded.id, userId),
      account.getAccount(),
    ]);

    setPreview(nextPreview);
    setPublished(existing);
    setSlug((current) => current || existing?.slug || suggestTemplateSlug(nextPreview.title));
    if (existing) setCategory(existing.category);
    setAttributionName((current) => {
      if (current.trim()) return current;
      if (existing?.attributionName) return existing.attributionName;
      return accountRow?.displayName?.trim() || 'Anonymous';
    });
    setReady(true);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const nestedTitles = useMemo(() => {
    if (!preview) return [];
    return preview.processes
      .filter((item) => item.key !== preview.rootKey)
      .map((item) => item.title);
  }, [preview]);

  async function runPublish() {
    if (!process || !preview) return;
    const nextSlug = slug.trim();
    if (!nextSlug) {
      setError('A slug is required to publish.');
      return;
    }
    if (!isTemplateCategory(category)) {
      setError('Choose an allowlisted category.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { sharedTemplate, auth } = getContainer();
      const session = await auth.getSession();
      const userId = session?.user.id;
      if (!userId) throw new Error('Sign in to publish a template.');

      const result = await sharedTemplate.publishFromProcess(process.id, {
        category,
        slug: nextSlug,
        attributionName: attributionName.trim() || 'Anonymous',
        publisherUserId: userId,
      });
      setPublished(result);
      setConfirmingUnpublish(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not publish.');
    } finally {
      setBusy(false);
    }
  }

  async function runUnpublish() {
    if (!published) return;
    setBusy(true);
    setError(null);
    try {
      await getContainer().sharedTemplate.unpublish(published.id);
      setPublished(null);
      setConfirmingUnpublish(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unpublish.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.textSecondary }}>Loading…</Text>
      </View>
    );
  }

  if (!process || process.deletedAt || !preview) {
    return (
      <View
        testID="publish-confirmation-missing"
        style={[styles.screen, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: 'Publish' }} />
        <Text style={{ color: colors.textSecondary }}>
          This process is not available to publish.
        </Text>
        <Pressable
          testID="publish-confirmation-back"
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.secondaryButton,
            { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
          ]}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      testID="publish-confirmation-screen"
      style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: 'Publish template' }} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text testID="publish-confirmation-intro" style={[styles.lead, { color: colors.text }]}>
          Review every field that will become public. This creates a snapshot — it does not live-share
          your private process. Photos and audio stay private in v1.
        </Text>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Public title</Text>
        <Text testID="publish-confirmation-title" style={[styles.value, { color: colors.text }]}>
          {preview.title || processTitle(process.title)}
        </Text>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Public notes</Text>
        <Text
          testID="publish-confirmation-notes"
          style={[styles.value, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]}>
          {preview.notes.trim() ? preview.notes : '(empty)'}
        </Text>

        <Text
          testID="publish-confirmation-media-excluded"
          style={[styles.banner, { color: colors.textSecondary, borderColor: colors.border }]}>
          Media excluded: images and audio will not be published.
        </Text>

        {nestedTitles.length > 0 ? (
          <View testID="publish-confirmation-nested" style={styles.block}>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              Nested process titles
            </Text>
            {nestedTitles.map((title, index) => (
              <Text
                key={`${title}-${index}`}
                testID={`publish-confirmation-nested-title-${index}`}
                style={[styles.value, { color: colors.text }]}>
                {title}
              </Text>
            ))}
          </View>
        ) : null}

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Steps that go public</Text>
        {preview.processes.map((item) => (
          <View
            key={item.key}
            testID={`publish-confirmation-process-${item.key}`}
            style={[styles.processCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text
              testID={`publish-confirmation-process-title-${item.key}`}
              style={[styles.processTitle, { color: colors.text }]}>
              {item.key === preview.rootKey ? 'Root' : 'Nested'}: {item.title}
            </Text>
            {item.steps.map((step, stepIndex) => (
              <View
                key={`${item.key}-${step.position}-${stepIndex}`}
                testID={`publish-confirmation-step-${item.key}-${stepIndex}`}
                style={styles.stepBlock}>
                <Text
                  testID={`publish-confirmation-step-body-${item.key}-${stepIndex}`}
                  style={{ color: colors.text, fontWeight: '600' }}>
                  {step.body || '(empty step)'}
                  {step.optional ? ' · optional' : ''}
                  {step.kind !== 'action' ? ` · ${step.kind}` : ''}
                </Text>
                {step.notes.trim() ? (
                  <Text
                    testID={`publish-confirmation-step-notes-${item.key}-${stepIndex}`}
                    style={{ color: colors.textSecondary, marginTop: 4 }}>
                    Notes: {step.notes}
                  </Text>
                ) : null}
                {step.url ? (
                  <Text
                    testID={`publish-confirmation-step-url-${item.key}-${stepIndex}`}
                    style={{ color: colors.tint, marginTop: 4 }}>
                    URL: {step.url}
                  </Text>
                ) : null}
                {step.childKey ? (
                  <Text
                    testID={`publish-confirmation-step-include-${item.key}-${stepIndex}`}
                    style={{ color: colors.textSecondary, marginTop: 4 }}>
                    Includes nested: {preview.processes.find((p) => p.key === step.childKey)?.title ?? step.childKey}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ))}

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Category</Text>
        <View testID="publish-confirmation-category-list" style={styles.categoryRow}>
          {PUBLISHABLE_TEMPLATE_CATEGORIES.map((item) => {
            const selected = item === category;
            return (
              <Pressable
                key={item}
                testID={`publish-confirmation-category-${item}`}
                onPress={() => setCategory(item)}
                disabled={Boolean(published)}
                style={({ pressed }) => [
                  styles.categoryChip,
                  {
                    borderColor: selected ? colors.tint : colors.border,
                    backgroundColor: selected ? colors.tint : colors.surface,
                    opacity: pressed || (published && !selected) ? 0.7 : 1,
                  },
                ]}>
                <Text style={{ color: selected ? '#fff' : colors.text, fontWeight: '600' }}>
                  {TEMPLATE_CATEGORY_LABELS[item]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Public URL slug</Text>
        <TextInput
          testID="publish-confirmation-slug"
          value={slug}
          editable={!published}
          onChangeText={setSlug}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="my-template-slug"
          placeholderTextColor={colors.textSecondary}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        />
        <Text testID="publish-confirmation-path" style={{ color: colors.textSecondary, marginTop: 6 }}>
          /t/{category.replace(/_/g, '-')}/{slug.trim() || '…'}
        </Text>

        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>Attribution name</Text>
        <TextInput
          testID="publish-confirmation-attribution"
          value={attributionName}
          editable={!published}
          onChangeText={setAttributionName}
          placeholder="Display name on the public page"
          placeholderTextColor={colors.textSecondary}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        />

        {published ? (
          <View testID="publish-confirmation-published" style={styles.block}>
            <Text style={[styles.value, { color: colors.text }]}>
              Published as /t/{published.category.replace(/_/g, '-')}/{published.slug}
            </Text>
            {confirmingUnpublish ? (
              <Text style={{ color: colors.textSecondary, marginTop: 8, lineHeight: 20 }}>
                Unpublish hides the public page. Existing imports keep their copies.
              </Text>
            ) : null}
            <View style={styles.actions}>
              {confirmingUnpublish ? (
                <Pressable
                  testID="publish-confirmation-unpublish-cancel"
                  onPress={() => setConfirmingUnpublish(false)}
                  disabled={busy}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    { borderColor: colors.border, opacity: pressed || busy ? 0.7 : 1 },
                  ]}>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
              ) : null}
              <Pressable
                testID={
                  confirmingUnpublish
                    ? 'publish-confirmation-unpublish-confirm'
                    : 'publish-confirmation-unpublish'
                }
                onPress={() => {
                  if (!confirmingUnpublish) {
                    setConfirmingUnpublish(true);
                    return;
                  }
                  void runUnpublish();
                }}
                disabled={busy}
                style={({ pressed }) => [
                  styles.dangerButton,
                  { borderColor: colors.danger, opacity: pressed || busy ? 0.7 : 1 },
                ]}>
                <Text style={{ color: colors.danger, fontWeight: '600' }}>
                  {confirmingUnpublish ? 'Unpublish now' : 'Unpublish'}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            testID="publish-confirmation-submit"
            onPress={() => void runPublish()}
            disabled={busy}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: colors.tint, opacity: pressed || busy ? 0.8 : 1 },
            ]}>
            <Text style={styles.primaryLabel}>{busy ? 'Publishing…' : 'Publish snapshot'}</Text>
          </Pressable>
        )}

        {error ? (
          <Text testID="publish-confirmation-error" style={[styles.error, { color: colors.danger }]}>
            {error}
          </Text>
        ) : null}

        <Pressable
          testID="publish-confirmation-done"
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.secondaryButton,
            { borderColor: colors.border, opacity: pressed ? 0.7 : 1, marginTop: 12 },
          ]}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>Done</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16 },
  scroll: { paddingBottom: 48, gap: 4 },
  lead: { fontSize: 16, lineHeight: 22, marginBottom: 12 },
  sectionLabel: { marginTop: 16, marginBottom: 6, fontSize: 13, fontWeight: '600' },
  value: { fontSize: 16, lineHeight: 22, padding: 12, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  banner: {
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    lineHeight: 20,
  },
  block: { marginTop: 8 },
  processCard: {
    marginTop: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  processTitle: { fontSize: 15, fontWeight: '700' },
  stepBlock: { paddingLeft: 4 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  primaryButton: {
    marginTop: 20,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryLabel: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondaryButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  error: { marginTop: 12, lineHeight: 20 },
});
