import Head from 'expo-router/head';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { Text } from '@/components/Themed';
import { getContainer } from '@/src/di/container';
import { E2E_SHARED_TEMPLATE_SEEDED_EVENT } from '@/src/di/e2e-online-seam';
import { getOrCreateAnonymousId } from '@/src/modules/analytics/anonymous-id';
import { useSession } from '@/src/modules/auth/session-context';
import { importPublicTemplate } from '@/src/modules/shared-template/import-public-template';
import { parseTemplateCategoryParam } from '@/src/modules/shared-template/parse-category';
import {
  buildPublicTemplateMetaDescription,
  viewPublicTemplate,
} from '@/src/modules/shared-template/view-public-template';
import type {
  PublicSharedTemplate,
  PublicTemplateProcess,
  PublicTemplateStep,
} from '@/src/ports/shared-template';

/** Session ledger so remounts do not re-emit import analytics for the same result. */
const importLedger = new Set<string>();

const INK = '#0C1A17';
const MIST = '#E8F2EE';
const TEAL = '#1F7A6B';
const TEAL_SOFT = '#2A9B87';
const AMBER = '#C9852A';
const SLATE = '#6B7C76';

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

const viewedLedger = new Set<string>();

function processByKey(
  template: PublicSharedTemplate,
  key: string,
): PublicTemplateProcess | undefined {
  return template.processes.find((process) => process.key === key);
}

function StepRow({ step, depth }: { step: PublicTemplateStep; depth: number }) {
  const kindLabel =
    step.kind === 'heading' ? 'Heading' : step.kind === 'note' ? 'Note' : step.optional ? 'Optional' : null;

  return (
    <View
      style={[styles.stepRow, depth > 0 && { paddingLeft: 12 + depth * 12 }]}
      testID={`public-template-step-${step.position}`}
    >
      {kindLabel ? <Text style={styles.stepKind}>{kindLabel}</Text> : null}
      <Text
        style={[
          styles.stepBody,
          step.kind === 'heading' && styles.stepHeading,
          step.kind === 'note' && styles.stepNote,
        ]}
      >
        {step.body || (step.kind === 'heading' ? 'Heading' : 'Step')}
      </Text>
      {step.notes.trim() ? <Text style={styles.stepNotes}>{step.notes}</Text> : null}
      {step.url ? (
        <Text style={styles.stepUrl} accessibilityRole="link">
          {step.url}
        </Text>
      ) : null}
    </View>
  );
}

function Outline({
  template,
  processKey,
  depth = 0,
}: {
  template: PublicSharedTemplate;
  processKey: string;
  depth?: number;
}) {
  const process = processByKey(template, processKey);
  if (!process) return null;

  return (
    <View style={depth === 0 ? styles.outline : styles.nestedOutline}>
      {depth > 0 ? (
        <Text style={styles.nestedTitle} testID={`public-template-nested-${process.key}`}>
          Includes: {process.title}
        </Text>
      ) : null}
      {process.notes.trim() && depth > 0 ? (
        <Text style={styles.nestedNotes}>{process.notes}</Text>
      ) : null}
      {process.steps.map((step) => (
        <View key={`${process.key}-${step.position}`}>
          <StepRow step={step} depth={depth} />
          {step.childKey ? (
            <Outline template={template} processKey={step.childKey} depth={depth + 1} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

export default function PublicTemplateScreen() {
  const params = useLocalSearchParams<{ category?: string; slug?: string }>();
  const router = useRouter();
  const { session } = useSession();
  const categoryParam = firstParam(params.category);
  const slugParam = firstParam(params.slug);
  const category = useMemo(() => parseTemplateCategoryParam(categoryParam), [categoryParam]);

  const { sharedTemplate, analytics, processes, pendingTemplateImport } = useMemo(() => {
    const container = getContainer();
    return {
      sharedTemplate: container.sharedTemplate,
      analytics: container.analytics,
      processes: container.processes,
      pendingTemplateImport: container.pendingTemplateImport,
    };
  }, []);

  const [template, setTemplate] = useState<PublicSharedTemplate | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroShift = useRef(new Animated.Value(16)).current;
  const outlineOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!category || !slugParam?.trim()) {
        if (!cancelled) {
          setTemplate(null);
          setLoadState('missing');
        }
        return;
      }

      setLoadState('loading');
      try {
        // Lazy AsyncStorage so Node/static analysis paths stay free of native imports.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const storage = require('@react-native-async-storage/async-storage').default;
        const anonymousId = await getOrCreateAnonymousId(storage);
        const result = await viewPublicTemplate({
          sharedTemplate,
          analytics,
          category,
          slug: slugParam,
          anonymousId,
          viewedLedger,
        });
        if (cancelled) return;
        setTemplate(result.template);
        setLoadState(result.template ? 'ready' : 'missing');
      } catch {
        if (!cancelled) {
          setTemplate(null);
          setLoadState('missing');
        }
      }
    }

    void load();

    // Playwright seeds the in-memory adapter after the first paint; re-fetch.
    const onSeeded = () => {
      void load();
    };
    if (typeof globalThis !== 'undefined' && 'addEventListener' in globalThis) {
      globalThis.addEventListener(E2E_SHARED_TEMPLATE_SEEDED_EVENT, onSeeded);
    }

    return () => {
      cancelled = true;
      if (typeof globalThis !== 'undefined' && 'removeEventListener' in globalThis) {
        globalThis.removeEventListener(E2E_SHARED_TEMPLATE_SEEDED_EVENT, onSeeded);
      }
    };
  }, [analytics, category, sharedTemplate, slugParam]);

  useEffect(() => {
    if (loadState !== 'ready') return;
    Animated.sequence([
      Animated.parallel([
        Animated.timing(heroOpacity, {
          toValue: 1,
          duration: 650,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(heroShift, {
          toValue: 0,
          duration: 650,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(outlineOpacity, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [heroOpacity, heroShift, loadState, outlineOpacity]);

  const metaDescription = template ? buildPublicTemplateMetaDescription(template) : 'Reckoner template';
  const pageTitle = template ? `${template.title} · Reckoner` : 'Template · Reckoner';
  const signedIn = Boolean(session?.user?.id);

  async function onImportCta() {
    if (!template) return;
    setImportError(null);

    // Signed-in: import snapshot into the importer's library (measurable).
    if (session?.user?.id) {
      setImportBusy(true);
      try {
        const result = await importPublicTemplate({
          sharedTemplate,
          analytics,
          processes,
          templateId: template.id,
          ownerId: session.user.id,
          templateCategory: template.category,
          hasNestedInclude: template.hasNestedInclude,
          importLedger,
        });
        await pendingTemplateImport.clear();
        router.replace(`/process/${result.rootProcessId}`);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Could not import this template.');
      } finally {
        setImportBusy(false);
      }
      return;
    }

    // Signed-out: store opaque template_id across early-access/auth (never checklist body).
    try {
      await pendingTemplateImport.save({
        templateId: template.id,
        category: template.category,
        savedAt: new Date().toISOString(),
      });
    } catch {
      // Query-string handoff below is the fallback if local storage fails.
    }

    router.push({
      pathname: '/early-access',
      params: {
        source: 'public_template',
        template_id: template.id,
      },
    });
  }

  return (
    <View style={styles.root} testID="public-template-screen">
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={metaDescription} />
        <meta property="og:title" content={template?.title ?? 'Reckoner'} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:type" content="website" />
      </Head>

      <View style={[styles.atmosphere, { pointerEvents: 'none' }]}>
        <View style={[styles.glow, styles.glowPrimary]} />
        <View style={[styles.glow, styles.glowSecondary]} />
        <View style={styles.grain} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {loadState === 'loading' ? (
          <Text style={styles.loading} testID="public-template-loading">
            Loading template…
          </Text>
        ) : null}

        {loadState === 'missing' ? (
          <View style={styles.missing} testID="public-template-missing">
            <Text style={styles.brand}>Reckoner</Text>
            <Text style={styles.missingTitle}>Template not found</Text>
            <Text style={styles.missingBody}>
              This public checklist may have been unpublished or the link is incomplete.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/early-access')}
              style={styles.secondaryCta}
              testID="public-template-missing-cta"
            >
              <Text style={styles.secondaryCtaLabel}>Get early access</Text>
            </Pressable>
          </View>
        ) : null}

        {loadState === 'ready' && template ? (
          <>
            <Animated.View
              style={[
                styles.hero,
                { opacity: heroOpacity, transform: [{ translateY: heroShift }] },
              ]}
            >
              <Text style={styles.brand} accessibilityRole="header">
                Reckoner
              </Text>
              <Text style={styles.title} testID="public-template-title">
                {template.title}
              </Text>
              <Text style={styles.attribution} testID="public-template-attribution">
                by {template.attributionName}
              </Text>
              {template.notes.trim() ? (
                <Text style={styles.summary} testID="public-template-summary">
                  {template.notes}
                </Text>
              ) : null}
              <Text style={styles.meta} testID="public-template-meta">
                {template.category.replace(/_/g, ' ')}
                {template.hasNestedInclude ? ' · includes nested routines' : ''}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  signedIn ? 'Import to my library' : 'Import to Reckoner'
                }
                disabled={importBusy}
                onPress={() => {
                  void onImportCta();
                }}
                style={[styles.primaryCta, importBusy && styles.primaryCtaDisabled]}
                testID="public-template-cta"
              >
                <Text style={styles.primaryCtaLabel}>
                  {importBusy
                    ? 'Importing…'
                    : signedIn
                      ? 'Import to my library'
                      : 'Import to Reckoner'}
                </Text>
              </Pressable>
              {importError ? (
                <Text style={styles.importError} testID="public-template-import-error">
                  {importError}
                </Text>
              ) : null}
            </Animated.View>

            <Animated.View style={{ opacity: outlineOpacity }}>
              <Text style={styles.sectionEyebrow}>Process outline</Text>
              <Outline template={template} processKey={template.rootKey} />
            </Animated.View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: MIST,
  },
  atmosphere: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    borderRadius: 999,
    opacity: 0.55,
  },
  glowPrimary: {
    width: 420,
    height: 420,
    backgroundColor: '#B7D8CF',
    top: -120,
    right: -80,
  },
  glowSecondary: {
    width: 320,
    height: 320,
    backgroundColor: '#D9E8C9',
    bottom: -60,
    left: -100,
  },
  grain: {
    ...StyleSheet.absoluteFill,
    opacity: 0.04,
    backgroundColor: INK,
  },
  scroll: {
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 64,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  loading: {
    color: SLATE,
    fontSize: 16,
    marginTop: 40,
  },
  missing: {
    paddingTop: 24,
    gap: 12,
  },
  missingTitle: {
    color: INK,
    fontSize: 28,
    fontWeight: '700',
  },
  missingBody: {
    color: SLATE,
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 8,
  },
  hero: {
    gap: 12,
    marginBottom: 36,
  },
  brand: {
    color: TEAL,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  title: {
    color: INK,
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -0.8,
    lineHeight: 42,
  },
  attribution: {
    color: SLATE,
    fontSize: 16,
  },
  summary: {
    color: INK,
    fontSize: 17,
    lineHeight: 26,
    marginTop: 4,
  },
  meta: {
    color: SLATE,
    fontSize: 13,
    textTransform: 'capitalize',
    marginBottom: 8,
  },
  primaryCta: {
    alignSelf: 'flex-start',
    backgroundColor: TEAL,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 10,
    marginTop: 4,
  },
  primaryCtaLabel: {
    color: '#F4FBF8',
    fontSize: 16,
    fontWeight: '700',
  },
  primaryCtaDisabled: {
    opacity: 0.7,
  },
  importError: {
    color: '#A33B2B',
    fontSize: 14,
    marginTop: 4,
  },
  secondaryCta: {
    alignSelf: 'flex-start',
    borderColor: TEAL,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
  },
  secondaryCtaLabel: {
    color: TEAL,
    fontSize: 15,
    fontWeight: '700',
  },
  sectionEyebrow: {
    color: AMBER,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 14,
  },
  outline: {
    gap: 10,
  },
  nestedOutline: {
    marginTop: 8,
    marginBottom: 8,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: TEAL_SOFT,
    gap: 8,
  },
  nestedTitle: {
    color: TEAL,
    fontSize: 15,
    fontWeight: '700',
  },
  nestedNotes: {
    color: SLATE,
    fontSize: 14,
    lineHeight: 20,
  },
  stepRow: {
    gap: 4,
    paddingVertical: 6,
  },
  stepKind: {
    color: SLATE,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  stepBody: {
    color: INK,
    fontSize: 16,
    lineHeight: 24,
  },
  stepHeading: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 6,
  },
  stepNote: {
    fontStyle: 'italic',
    color: '#3D4F49',
  },
  stepNotes: {
    color: SLATE,
    fontSize: 14,
    lineHeight: 20,
  },
  stepUrl: {
    color: TEAL,
    fontSize: 13,
  },
});
