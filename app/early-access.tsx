import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { Text } from '@/components/Themed';
import { getContainer } from '@/src/di/container';
import {
  EARLY_ACCESS_HOBBIES,
  normalizeEarlyAccessAttribution,
  type EarlyAccessHobby,
} from '@/src/domain/early-access';
import { getOrCreateAnonymousId } from '@/src/modules/analytics/anonymous-id';
import { submitEarlyAccessWithAttribution } from '@/src/modules/analytics/growth-attribution';

const INK = '#0C1A17';
const MIST = '#E8F2EE';
const TEAL = '#1F7A6B';
const TEAL_SOFT = '#2A9B87';
const AMBER = '#C9852A';
const SLATE = '#6B7C76';

const WORKFLOWS = [
  {
    hobby: 'Photography',
    title: 'Camera bag pack-out',
    detail: 'Lenses, batteries, cards, and the body check you keep rewriting.',
  },
  {
    hobby: 'Cycling',
    title: 'Pre-ride bike tune-up',
    detail: 'Tires, brakes, drivetrain, lights — before the long ride, not after.',
  },
  {
    hobby: '3D printing',
    title: 'Printer maintenance',
    detail: 'Nozzle, bed, belts, and calibration steps you run every few weeks.',
  },
] as const;

const HOBBY_LABELS: Record<EarlyAccessHobby, string> = {
  photography: 'Photography',
  cycling: 'Cycling',
  '3d-printing': '3D printing',
  other: 'Other hobby',
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function EarlyAccessScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { earlyAccess, analytics, growthAttribution, pendingTemplateImport } = useMemo(() => {
    const container = getContainer();
    return {
      earlyAccess: container.earlyAccess,
      analytics: container.analytics,
      growthAttribution: container.growthAttribution,
      pendingTemplateImport: container.pendingTemplateImport,
    };
  }, []);
  const scrollRef = useRef<ScrollView>(null);
  const formOffsetY = useRef(0);

  const pendingTemplateId = firstParam(params.template_id as string | string[] | undefined)?.trim();

  const attribution = useMemo(
    () =>
      normalizeEarlyAccessAttribution({
        source: firstParam(params.source as string | string[] | undefined),
        utm_source: firstParam(params.utm_source as string | string[] | undefined),
        utm_medium: firstParam(params.utm_medium as string | string[] | undefined),
        utm_campaign: firstParam(params.utm_campaign as string | string[] | undefined),
        utm_content: firstParam(params.utm_content as string | string[] | undefined),
      }),
    [params.source, params.utm_source, params.utm_medium, params.utm_campaign, params.utm_content],
  );

  // Persist opaque template_id from public-page CTA across early-access → sign-in.
  useEffect(() => {
    if (!pendingTemplateId) return;
    void pendingTemplateImport.save({
      templateId: pendingTemplateId,
      savedAt: new Date().toISOString(),
    });
  }, [pendingTemplateId, pendingTemplateImport]);

  const [email, setEmail] = useState('');
  const [primaryHobby, setPrimaryHobby] = useState<EarlyAccessHobby | ''>('');
  const [recurringChecklist, setRecurringChecklist] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const heroOpacity = useRef(new Animated.Value(0)).current;
  const heroShift = useRef(new Animated.Value(18)).current;
  const examplesOpacity = useRef(new Animated.Value(0)).current;
  const ctaScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(heroOpacity, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(heroShift, {
          toValue: 0,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(examplesOpacity, {
        toValue: 1,
        duration: 550,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(ctaScale, {
          toValue: 1.02,
          duration: 1200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(ctaScale, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [ctaScale, examplesOpacity, heroOpacity, heroShift]);

  const canSubmit =
    Boolean(email.trim()) && Boolean(primaryHobby) && Boolean(recurringChecklist.trim()) && !busy;

  async function onSubmit() {
    if (!canSubmit || !primaryHobby) return;
    setBusy(true);
    setError(null);
    try {
      // Lazy AsyncStorage so Node/static analysis paths stay free of native imports.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const storage = require('@react-native-async-storage/async-storage').default;
      const anonymousId = await getOrCreateAnonymousId(storage);
      await submitEarlyAccessWithAttribution({
        earlyAccess,
        analytics,
        attributionStore: growthAttribution,
        anonymousId,
        input: {
          email: email.trim(),
          primaryHobby,
          recurringChecklist: recurringChecklist.trim(),
          attribution,
        },
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.root} testID="early-access-screen">
      <View style={styles.atmosphere} pointerEvents="none">
        <View style={[styles.glow, styles.glowPrimary]} />
        <View style={[styles.glow, styles.glowSecondary]} />
        <View style={styles.grain} />
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.hero,
            { opacity: heroOpacity, transform: [{ translateY: heroShift }] },
          ]}
        >
          <Text style={styles.brand} accessibilityRole="header">
            Reckoner
          </Text>
          <Text style={styles.headline}>Reusable checklists for serious hobbies.</Text>
          <Text style={styles.lede}>
            Pack-outs, tune-ups, setup routines, and maintenance checks you can run again and again.
          </Text>
          <Animated.View style={{ transform: [{ scale: ctaScale }] }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Get early access"
              onPress={() => {
                scrollRef.current?.scrollTo({ y: Math.max(formOffsetY.current - 24, 0), animated: true });
              }}
              style={styles.primaryCta}
              testID="early-access-cta"
            >
              <Text style={styles.primaryCtaLabel}>Get early access</Text>
            </Pressable>
          </Animated.View>
        </Animated.View>

        <Animated.View style={[styles.examples, { opacity: examplesOpacity }]}>
          <Text style={styles.sectionEyebrow}>Example workflows</Text>
          {WORKFLOWS.map((item) => (
            <View key={item.title} style={styles.exampleRow}>
              <Text style={styles.exampleHobby}>{item.hobby}</Text>
              <Text style={styles.exampleTitle}>{item.title}</Text>
              <Text style={styles.exampleDetail}>{item.detail}</Text>
            </View>
          ))}
          <Text style={styles.differentiator}>
            Nest processes inside processes — “Pack camera bag” can include “Camera body check,” so
            shared sub-routines stay current everywhere they are used.
          </Text>
        </Animated.View>

        <View
          style={styles.formSection}
          testID="early-access-form"
          onLayout={(event: LayoutChangeEvent) => {
            formOffsetY.current = event.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.formTitle}>Join the beta</Text>
          <Text style={styles.formLede}>
            Tell us your hobby and the checklist you want to stop rebuilding.
          </Text>

          {done ? (
            <View style={styles.successBox} testID="early-access-success">
              <Text style={styles.successTitle}>You are on the list.</Text>
              <Text style={styles.successBody}>
                We will reach out when your hobby wedge opens. No spam — just the beta invite.
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.label}>Email</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder="you@example.com"
                placeholderTextColor={SLATE}
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                testID="early-access-email"
              />

              <Text style={styles.label}>Primary hobby</Text>
              <View style={styles.hobbyRow}>
                {EARLY_ACCESS_HOBBIES.map((hobby) => {
                  const selected = primaryHobby === hobby;
                  return (
                    <Pressable
                      key={hobby}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setPrimaryHobby(hobby)}
                      style={[styles.hobbyChip, selected && styles.hobbyChipSelected]}
                      testID={`early-access-hobby-${hobby}`}
                    >
                      <Text style={[styles.hobbyChipLabel, selected && styles.hobbyChipLabelSelected]}>
                        {HOBBY_LABELS[hobby]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>What recurring checklist would you use Reckoner for?</Text>
              <TextInput
                multiline
                placeholder="e.g. Camera bag pack-out for weekend shoots"
                placeholderTextColor={SLATE}
                style={[styles.input, styles.textArea]}
                value={recurringChecklist}
                onChangeText={setRecurringChecklist}
                testID="early-access-checklist"
              />

              {error ? (
                <Text style={styles.error} testID="early-access-error">
                  {error}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                disabled={!canSubmit}
                onPress={onSubmit}
                style={[styles.submit, !canSubmit && styles.submitDisabled]}
                testID="early-access-submit"
              >
                <Text style={styles.submitLabel}>{busy ? 'Sending…' : 'Get early access'}</Text>
              </Pressable>
            </>
          )}

          <Text style={styles.privacyNote} testID="early-access-privacy">
            We store your email and answers to contact you about the beta. Structured hobby and
            source tags may be used in product metrics. Your free-text checklist answer is for
            research outreach only — it is not sent as analytics event content.
          </Text>

          <Pressable
            accessibilityRole="link"
            onPress={() =>
              router.push({
                pathname: '/sign-in',
                params: pendingTemplateId ? { template_id: pendingTemplateId } : {},
              })
            }
            style={styles.signInLink}
            testID="early-access-sign-in-link"
          >
            <Text style={styles.signInLinkLabel}>Already have access? Sign in</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: INK,
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage:
            'radial-gradient(1200px 700px at 12% -10%, rgba(42,155,135,0.35), transparent 55%), radial-gradient(900px 600px at 90% 10%, rgba(201,133,42,0.18), transparent 50%), linear-gradient(165deg, #071310 0%, #0C1A17 45%, #10241F 100%)',
        } as object)
      : null),
  },
  atmosphere: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    borderRadius: 999,
    opacity: Platform.OS === 'web' ? 0 : 0.35,
  },
  glowPrimary: {
    width: 420,
    height: 420,
    top: -120,
    left: -80,
    backgroundColor: TEAL_SOFT,
  },
  glowSecondary: {
    width: 320,
    height: 320,
    top: 40,
    right: -100,
    backgroundColor: AMBER,
    opacity: Platform.OS === 'web' ? 0 : 0.18,
  },
  grain: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
  },
  scroll: {
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'web' ? 72 : 56,
    paddingBottom: 64,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  hero: {
    marginBottom: 56,
  },
  brand: {
    fontFamily: 'SpaceMono',
    fontSize: Platform.OS === 'web' ? 56 : 42,
    lineHeight: Platform.OS === 'web' ? 64 : 48,
    color: MIST,
    letterSpacing: 1,
    marginBottom: 20,
  },
  headline: {
    fontFamily: 'SpaceMono',
    fontSize: Platform.OS === 'web' ? 28 : 24,
    lineHeight: Platform.OS === 'web' ? 36 : 32,
    color: MIST,
    marginBottom: 14,
    maxWidth: 540,
  },
  lede: {
    fontSize: 17,
    lineHeight: 26,
    color: SLATE,
    marginBottom: 28,
    maxWidth: 480,
  },
  primaryCta: {
    alignSelf: 'flex-start',
    backgroundColor: AMBER,
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  primaryCtaLabel: {
    fontFamily: 'SpaceMono',
    fontSize: 15,
    color: INK,
    letterSpacing: 0.4,
  },
  examples: {
    marginBottom: 56,
    gap: 28,
  },
  sectionEyebrow: {
    fontFamily: 'SpaceMono',
    fontSize: 12,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: TEAL_SOFT,
    marginBottom: 4,
  },
  exampleRow: {
    borderLeftWidth: 2,
    borderLeftColor: TEAL,
    paddingLeft: 16,
    gap: 4,
  },
  exampleHobby: {
    fontFamily: 'SpaceMono',
    fontSize: 12,
    color: TEAL_SOFT,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  exampleTitle: {
    fontSize: 20,
    color: MIST,
    fontWeight: '600',
  },
  exampleDetail: {
    fontSize: 15,
    lineHeight: 22,
    color: SLATE,
    maxWidth: 480,
  },
  differentiator: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 24,
    color: MIST,
    opacity: 0.9,
    maxWidth: 520,
  },
  formSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(232,242,238,0.18)',
    paddingTop: 36,
    gap: 10,
  },
  formTitle: {
    fontFamily: 'SpaceMono',
    fontSize: 24,
    color: MIST,
    marginBottom: 4,
  },
  formLede: {
    fontSize: 15,
    lineHeight: 22,
    color: SLATE,
    marginBottom: 12,
  },
  label: {
    fontFamily: 'SpaceMono',
    fontSize: 12,
    letterSpacing: 0.6,
    color: TEAL_SOFT,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: 'rgba(232,242,238,0.22)',
    backgroundColor: 'rgba(7,19,16,0.55)',
    color: MIST,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'web' ? 12 : 10,
    fontSize: 16,
  },
  textArea: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  hobbyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  hobbyChip: {
    borderWidth: 1,
    borderColor: 'rgba(232,242,238,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  hobbyChipSelected: {
    borderColor: TEAL_SOFT,
    backgroundColor: 'rgba(42,155,135,0.2)',
  },
  hobbyChipLabel: {
    color: SLATE,
    fontSize: 14,
  },
  hobbyChipLabelSelected: {
    color: MIST,
  },
  error: {
    color: '#F87171',
    marginTop: 4,
  },
  submit: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: AMBER,
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitLabel: {
    fontFamily: 'SpaceMono',
    fontSize: 15,
    color: INK,
  },
  successBox: {
    paddingVertical: 12,
    gap: 8,
  },
  successTitle: {
    fontFamily: 'SpaceMono',
    fontSize: 20,
    color: MIST,
  },
  successBody: {
    fontSize: 15,
    lineHeight: 22,
    color: SLATE,
  },
  privacyNote: {
    marginTop: 16,
    fontSize: 13,
    lineHeight: 20,
    color: SLATE,
  },
  signInLink: {
    marginTop: 20,
    alignSelf: 'flex-start',
  },
  signInLinkLabel: {
    color: SLATE,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
});
