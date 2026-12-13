import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { Stack, useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRun } from '@/features/run/hooks/useRun';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { logger } from '@/shared/lib/logger';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Field, Pill, Row } from '@/shared/ui/primitives';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { useScanActions, type ScanResolution } from '../hooks/useScanActions';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];
/** A rejected code is ignored for this long, so a bad label doesn't buzz on repeat. */
const REJECT_COOLDOWN_MS = 3000;

type Phase =
  | { kind: 'scanning' }
  | { kind: 'looking' }
  | { kind: 'invalid' }
  | { kind: 'typing' }
  | Extract<ScanResolution, { kind: 'duplicate' }>;

export default function ScannerScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const actions = useScanActions();
  const { data: view } = useRun(runId);
  const money = useMoney(view?.run.currency);
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>({ kind: 'scanning' });
  const [torch, setTorch] = useState(false);
  const [typed, setTyped] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const busy = useRef(false);
  const rejected = useRef<{ code: string; at: number } | null>(null);

  // Coming back from the add-item screen: ready for the next item.
  useFocusEffect(
    useCallback(() => {
      busy.current = false;
      setPhase({ kind: 'scanning' });
    }, []),
  );

  const handleCode = async (code: string, type?: string) => {
    if (busy.current) return;
    const last = rejected.current;
    if (last && last.code === code && Date.now() - last.at < REJECT_COOLDOWN_MS) return;
    busy.current = true;
    haptics.light();
    setNotice(null);
    setPhase({ kind: 'looking' });
    try {
      const res = await actions.resolveScan(runId, code, type);
      if (res.kind === 'invalid') {
        rejected.current = { code, at: Date.now() };
        haptics.warning();
        setPhase({ kind: 'invalid' });
        AccessibilityInfo.announceForAccessibility(t('scanner.invalid'));
        busy.current = false;
        return;
      }
      if (res.kind === 'duplicate') {
        setPhase(res);
        return;
      }
      setTyped('');
      router.push({
        pathname: '/run/[runId]/item',
        params: {
          runId,
          barcode: res.barcode,
          found: res.found,
          ...(res.productId ? { productId: res.productId } : {}),
        },
      });
    } catch (e) {
      logger.error('Scan failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
      busy.current = false;
      setPhase({ kind: 'scanning' });
    }
  };

  const resume = () => {
    busy.current = false;
    setPhase({ kind: 'scanning' });
  };

  const addOneMore = async (itemId: string, name: string) => {
    try {
      const res = await actions.incrementItem(itemId);
      haptics.success();
      const qty = res.view.items.find((i) => i.id === itemId)?.quantity ?? 0;
      const msg = t('scanner.addedOneMore', { name, qty });
      setNotice(msg);
      AccessibilityInfo.announceForAccessibility(msg);
    } catch (e) {
      logger.error('Add one more failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    }
    resume();
  };

  const granted = permission?.granted === true;
  const scanning = phase.kind === 'scanning';
  const remaining = view ? view.remainingMinor : null;

  return (
    <View testID="scanner-screen" style={{ flex: 1, backgroundColor: '#0B0B18' }}>
      <Stack.Screen
        options={{
          title: t('scanner.title'),
          headerRight: () => (
            <Pressable
              testID="scanner-done"
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel={t('scanner.done')}
              style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: spacing.sm }}
            >
              <AppText variant="label" color={colors.onHero}>
                {t('scanner.done')}
              </AppText>
            </Pressable>
          ),
        }}
      />

      {/* Camera, only while this screen is in front, so it is released on the add-item screen. */}
      {granted && focused ? (
        <CameraView
          testID="scanner-camera"
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
          onBarcodeScanned={scanning ? (r) => void handleCode(r.data, r.type) : undefined}
        />
      ) : null}

      <View style={{ flex: 1, padding: spacing.lg, gap: spacing.lg }}>
        {remaining !== null ? (
          <View>
            <Pill
              style={{ alignSelf: 'center' }}
              testID="scanner-remaining"
              tone={remaining < 0 ? 'red' : 'green'}
              icon="heart"
              label={t('scanner.left', { amount: money(remaining) })}
            />
          </View>
        ) : null}

        {granted ? (
          <View style={styles.frameArea} pointerEvents="none">
            <View style={styles.frame}>
              {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
                <View
                  key={c}
                  style={[
                    styles.corner,
                    { borderColor: scanning ? colors.gold : colors.accent.grey },
                    c[0] === 't'
                      ? { top: -3, borderTopWidth: 6 }
                      : { bottom: -3, borderBottomWidth: 6 },
                    c[1] === 'l'
                      ? { left: -3, borderLeftWidth: 6 }
                      : { right: -3, borderRightWidth: 6 },
                  ]}
                />
              ))}
            </View>
            <AppText variant="label" center color="#FFFFFF" style={styles.guide}>
              {t('scanner.guide')}
            </AppText>
          </View>
        ) : (
          <PermissionCard
            canAsk={permission?.canAskAgain !== false}
            onAllow={() => void requestPermission()}
          />
        )}
      </View>

      {/* Bottom panel: what happened, and the fallbacks. */}
      <View
        style={[
          styles.panel,
          { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, spacing.lg) },
        ]}
      >
        {phase.kind === 'looking' ? (
          <Row style={{ alignItems: 'center' }}>
            <ActivityIndicator color={colors.primary} />
            <AppText variant="label">{t('scanner.looking')}</AppText>
          </Row>
        ) : null}

        {phase.kind === 'invalid' ? (
          <Row style={{ alignItems: 'center' }}>
            <Tile name="x" color={colors.accent.red} size={32} />
            <AppText testID="scanner-invalid" style={{ flex: 1 }}>
              {t('scanner.invalid')}
            </AppText>
          </Row>
        ) : null}

        {notice && scanning ? (
          <Row style={{ alignItems: 'center' }}>
            <Tile name="check" color={colors.accent.green} size={32} />
            <AppText testID="scanner-notice" variant="label" style={{ flex: 1 }}>
              {notice}
            </AppText>
          </Row>
        ) : null}

        {phase.kind === 'duplicate' ? (
          <DuplicatePrompt
            name={phase.item.name ?? ''}
            qty={phase.item.quantity}
            onOneMore={() => void addOneMore(phase.item.id, phase.item.name ?? '')}
            onNewLine={() =>
              router.push({
                pathname: '/run/[runId]/item',
                params: {
                  runId,
                  barcode: phase.barcode,
                  found: 'saved',
                  ...(phase.item.productId ? { productId: phase.item.productId } : {}),
                },
              })
            }
            onCancel={resume}
          />
        ) : null}

        {phase.kind === 'typing' ? (
          <View style={{ gap: spacing.sm }}>
            <Field
              testID="scanner-code-input"
              label={t('scanner.barcodeLabel')}
              hint={t('scanner.barcodeHint')}
              value={typed}
              onChangeText={setTyped}
              keyboardType="number-pad"
              maxLength={16}
              autoFocus
              onSubmitEditing={() => {
                busy.current = false;
                void handleCode(typed);
              }}
            />
            <Row>
              <Button
                variant="secondary"
                label={t('common.cancel')}
                style={{ flex: 1 }}
                onPress={resume}
              />
              <Button
                testID="scanner-lookup"
                label={t('scanner.lookUp')}
                icon="scan"
                style={{ flex: 1 }}
                disabled={typed.trim().length < 8}
                onPress={() => {
                  busy.current = false;
                  void handleCode(typed);
                }}
              />
            </Row>
          </View>
        ) : null}

        {phase.kind !== 'duplicate' && phase.kind !== 'typing' ? (
          <Row>
            {granted ? (
              <ToolButton
                testID="scanner-torch"
                icon="bolt"
                label={t('scanner.torch')}
                a11y={torch ? t('scanner.torchOff') : t('scanner.torchOn')}
                active={torch}
                onPress={() => setTorch((v) => !v)}
              />
            ) : null}
            <ToolButton
              testID="scanner-type"
              icon="edit"
              label={t('scanner.typeBarcode')}
              onPress={() => {
                busy.current = true;
                setPhase({ kind: 'typing' });
              }}
            />
            <ToolButton
              testID="scanner-manual"
              icon="plus"
              label={t('scanner.addManually')}
              onPress={() => router.push({ pathname: '/run/[runId]/item', params: { runId } })}
            />
          </Row>
        ) : null}
      </View>
    </View>
  );
}

function ToolButton({
  icon,
  label,
  a11y,
  active,
  onPress,
  testID,
}: {
  icon: 'bolt' | 'edit' | 'plus';
  label: string;
  a11y?: string;
  active?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      style={({ pressed }) => [
        styles.tool,
        {
          backgroundColor: active ? colors.gold : colors.surfaceAlt,
          borderColor: active ? colors.goldEdge : colors.border,
          borderBottomWidth: pressed ? 2 : 4,
        },
      ]}
    >
      <Icon name={icon} size={22} color={active ? colors.onGold : colors.text} />
      <AppText variant="caption" color={active ? colors.onGold : colors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

function DuplicatePrompt({
  name,
  qty,
  onOneMore,
  onNewLine,
  onCancel,
}: {
  name: string;
  qty: number;
  onOneMore: () => void;
  onNewLine: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View testID="scanner-duplicate" style={{ gap: spacing.sm }}>
      <Row style={{ alignItems: 'center' }}>
        <Tile name="repeat" color={colors.accent.blue} size={40} />
        <View style={{ flex: 1 }}>
          <AppText variant="heading">{t('scanner.duplicateTitle')}</AppText>
          <AppText muted>{t('scanner.duplicateBody', { name, qty })}</AppText>
        </View>
      </Row>
      <Button
        testID="scanner-one-more"
        variant="go"
        icon="plus"
        label={t('scanner.addOneMore')}
        accessibilityLabel={t('scanner.addOneMoreA11y', { name, qty: qty + 1 })}
        onPress={onOneMore}
      />
      <Row>
        <Button variant="ghost" label={t('common.cancel')} style={{ flex: 1 }} onPress={onCancel} />
        <Button
          testID="scanner-new-line"
          variant="secondary"
          label={t('scanner.addNewLine')}
          style={{ flex: 2 }}
          onPress={onNewLine}
        />
      </Row>
    </View>
  );
}

function PermissionCard({ canAsk, onAllow }: { canAsk: boolean; onAllow: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Card style={{ gap: spacing.md }}>
      <Row style={{ alignItems: 'center' }}>
        <Tile name="scan" color={colors.accent.blue} size={44} />
        <AppText variant="heading" style={{ flex: 1 }} accessibilityRole="header">
          {t('scanner.permissionTitle')}
        </AppText>
      </Row>
      <AppText muted>
        {canAsk ? t('scanner.permissionBody') : t('scanner.permissionBlocked')}
      </AppText>
      {canAsk ? (
        <Button
          testID="scanner-allow"
          icon="scan"
          label={t('scanner.allowCamera')}
          onPress={onAllow}
        />
      ) : (
        <Button
          testID="scanner-settings"
          icon="gear"
          label={t('scanner.openSettings')}
          onPress={() => void Linking.openSettings()}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  frameArea: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  frame: { width: '86%', maxWidth: 340, aspectRatio: 1.6, borderRadius: radius.lg },
  corner: { position: 'absolute', width: 38, height: 38, borderRadius: 10 },
  guide: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  panel: {
    borderTopLeftRadius: radius.lg + 6,
    borderTopRightRadius: radius.lg + 6,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  tool: {
    flex: 1,
    minHeight: TOUCH + 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: radius.md,
    borderWidth: 2,
  },
});
