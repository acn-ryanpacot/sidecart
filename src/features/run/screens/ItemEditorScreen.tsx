import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';

import {
  lineTotalMinor,
  parseWeightInput,
  weightMilliToString,
  type PricingMode,
  type WeightUnit,
} from '@/domain/lineItems';
import {
  bpsToPercentString,
  currencyDigits,
  minorToInputString,
  parseMoneyInput,
  parsePercentBps,
} from '@/domain/money';
import { packUnitPrice, parsePackSize, prefersImperial } from '@/domain/unitPrice';
import { useFeatureAccess } from '@/features/levels/hooks/useEngagement';
import { usePackSizeText, useUnitPriceLabel } from '@/features/prices/hooks/usePrices';
import { formatDate } from '@/shared/format';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { CATEGORY_LOOK } from '@/shared/ui/icons';
import {
  AppText,
  Button,
  Chip,
  Field,
  Pill,
  Row,
  Segmented,
  ToggleRow,
} from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { useScanActions, type ScanPrefill } from '@/features/scanner/hooks/useScanActions';

import { useCategories } from '../hooks/useCategories';
import {
  useRunActions,
  type ItemDraft,
  type ProductSuggestion,
  type RunLine,
  type RunView,
} from '../hooks/useRunActions';

const WEIGHT_UNITS: WeightUnit[] = ['kg', 'g', 'lb', 'oz'];

interface FormState {
  name: string;
  price: string;
  mode: PricingMode;
  quantity: number;
  weight: string;
  weightUnit: WeightUnit;
  categoryId: string | null;
  isTaxable: boolean;
  discountKind: 'amount' | 'percent';
  discount: string;
  lastPaidAt: number | null;
  /** F5 pack size as typed ("500 g"). */
  packSize: string;
}

/** Set when the item comes from the scanner, or from ticking a list item. */
interface ScanContext {
  barcode: string | null;
  productId: string | null;
  found: 'saved' | 'online' | 'none' | 'list';
  prefill: ScanPrefill | null;
  /** The shopping-list item this line ticks off. */
  listItemId?: string | null;
  listName?: string;
  listQuantity?: number;
}

export default function ItemEditorScreen() {
  const params = useLocalSearchParams<{
    runId: string;
    itemId?: string;
    barcode?: string;
    productId?: string;
    found?: 'saved' | 'online' | 'none';
    listItemId?: string;
  }>();
  const { runId, itemId, barcode, productId, found, listItemId } = params;
  const { colors } = useTheme();
  const actions = useRunActions();
  const scanActions = useScanActions();
  const runView = useAsyncData(() => actions.getRunView(runId), [runId]);
  // A ticked list item pre-fills from its product, the same way a scan does.
  const prefillProductId =
    productId ??
    (listItemId ? runView.data?.list?.items.find((i) => i.id === listItemId)?.productId : null) ??
    null;
  const prefill = useAsyncData(
    async () =>
      prefillProductId && runView.data
        ? scanActions.getScanPrefill(prefillProductId, runView.data.run.storeId)
        : null,
    [prefillProductId, runView.data?.run.storeId],
  );
  const editingLine = runView.data?.items.find((i) => i.id === itemId);
  const priceAccess = useFeatureAccess('priceHistory');
  const sizesOn = priceAccess?.unlocked === true;
  const sizeProductId = editingLine?.productId ?? prefillProductId;
  const packSize = usePackSizeText(sizeProductId, sizesOn);
  if (
    !runView.data ||
    (prefillProductId && prefill.loading) ||
    priceAccess === null ||
    (sizesOn && sizeProductId && packSize.loading)
  ) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  const editing = runView.data.items.find((i) => i.id === itemId);
  const listItem = listItemId
    ? runView.data.list?.items.find((i) => i.id === listItemId)
    : undefined;
  const scan: ScanContext | undefined =
    !editing && listItem
      ? {
          barcode: null,
          productId: listItem.productId,
          found: 'list',
          prefill: prefill.data ?? null,
          listItemId: listItem.id,
          listName: listItem.name,
          listQuantity: listItem.quantity,
        }
      : !editing && (barcode || productId)
        ? {
            barcode: barcode ?? null,
            productId: productId ?? null,
            found: found ?? 'none',
            prefill: prefill.data ?? null,
          }
        : undefined;
  return (
    <ItemForm
      key={editing?.id ?? `${barcode ?? ''}:${productId ?? ''}:${listItemId ?? ''}`}
      runId={runId}
      view={runView.data}
      editing={editing}
      scan={scan}
      sizesOn={sizesOn}
      initialPackSize={packSize.data ?? ''}
    />
  );
}

function ItemForm({
  runId,
  view,
  editing,
  scan,
  sizesOn,
  initialPackSize,
}: {
  runId: string;
  view: RunView;
  editing: RunLine | undefined;
  scan?: ScanContext;
  /** Level 3: pack sizes and unit prices. */
  sizesOn: boolean;
  initialPackSize: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const settings = useSettings();
  const actions = useRunActions();
  const categories = useCategories();
  const currency = view.run.currency;
  const storeId = view.run.storeId;
  const money = useMoney(currency);
  const unitLabel = useUnitPriceLabel(currency);

  const blank = (): FormState => ({
    name: '',
    price: '',
    mode: 'each',
    quantity: 1,
    weight: '',
    weightUnit: settings.weightUnit,
    categoryId: null,
    isTaxable: true,
    discountKind: 'amount',
    discount: '',
    lastPaidAt: null,
    packSize: '',
  });
  const fromItem = (item: RunLine): FormState => ({
    name: item.name ?? '',
    price: minorToInputString(item.unitPriceMinor, currency),
    mode: item.pricingMode,
    quantity: item.quantity,
    weight: item.weightMilli ? weightMilliToString(item.weightMilli) : '',
    weightUnit: item.weightUnit ?? settings.weightUnit,
    categoryId: item.categoryId,
    isTaxable: item.isTaxable,
    discountKind: item.discountPercentBps !== null ? 'percent' : 'amount',
    discount:
      item.discountPercentBps !== null
        ? bpsToPercentString(item.discountPercentBps)
        : item.discountMinor > 0
          ? minorToInputString(item.discountMinor, currency)
          : '',
    lastPaidAt: null,
    packSize: initialPackSize,
  });
  const fromScan = (s: ScanContext): FormState => {
    const p = s.prefill;
    const last = p?.lastPrice;
    return {
      ...blank(),
      name: p?.name || s.listName || '',
      quantity: s.listQuantity ?? 1,
      packSize: initialPackSize,
      categoryId: p?.categoryId ?? null,
      isTaxable: p?.categoryTaxable ?? true,
      ...(last
        ? {
            price: minorToInputString(last.unitPriceMinor, currency),
            mode: last.pricingMode,
            weightUnit: last.weightUnit ?? settings.weightUnit,
            lastPaidAt: last.observedAt,
          }
        : {}),
    };
  };
  const [form, setForm] = useState<FormState>(() =>
    editing ? fromItem(editing) : scan ? fromScan(scan) : blank(),
  );
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([]);
  // F4: one-tap usuals at this store, offered on a blank new item.
  const usuals = useAsyncData(
    () => (editing || scan ? Promise.resolve([]) : actions.suggestUsuals(storeId)),
    [storeId, !!editing, !!scan],
  );
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const onNameChange = (name: string) => {
    set({ name, lastPaidAt: null });
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!storeId || name.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    searchTimer.current = setTimeout(() => {
      actions
        .suggestProducts(name, storeId)
        .then((s) => setSuggestions(s.filter((p) => p.name !== name)))
        .catch(logger.warn);
    }, 200);
  };

  const pickSuggestion = (s: ProductSuggestion) => {
    const category = categories.data?.find((c) => c.id === s.categoryId);
    set({
      name: s.name,
      categoryId: s.categoryId,
      isTaxable: category ? category.defaultTaxable : form.isTaxable,
      ...(s.lastPrice
        ? {
            price: minorToInputString(s.lastPrice.unitPriceMinor, currency),
            mode: s.lastPrice.pricingMode,
            weightUnit: s.lastPrice.weightUnit ?? form.weightUnit,
            lastPaidAt: s.lastPrice.observedAt,
          }
        : {}),
    });
    setSuggestions([]);
  };

  // Parse and validate (domain functions; no floats).
  const price = parseMoneyInput(form.price, currency);
  const weightMilli = form.mode === 'weight' ? parseWeightInput(form.weight) : null;
  const discountPercentBps =
    form.discountKind === 'percent' && form.discount.trim() !== ''
      ? parsePercentBps(form.discount)
      : null;
  const discountAmount =
    form.discountKind === 'amount' && form.discount.trim() !== ''
      ? parseMoneyInput(form.discount, currency)
      : { ok: true as const, value: 0 };
  // A new scanned product must be named so the barcode can be remembered.
  const needsName = !!scan && !scan.productId && form.name.trim() === '';
  const showSize = sizesOn && form.mode === 'each';
  const parsedSize = showSize && form.packSize.trim() ? parsePackSize(form.packSize) : null;
  const errors = {
    name: needsName ? t('item.nameRequired') : null,
    price: !price.ok ? t(`money.${price.error}`) : null,
    weight: form.mode === 'weight' && weightMilli === null ? t('item.weightInvalid') : null,
    discount:
      form.discountKind === 'percent' && form.discount.trim() !== '' && discountPercentBps === null
        ? t('item.discountPercentInvalid')
        : !discountAmount.ok
          ? t(`money.${discountAmount.error}`)
          : null,
    packSize:
      showSize && form.packSize.trim() !== '' && parsedSize === null
        ? t('item.packSizeInvalid')
        : null,
  };
  const valid =
    !errors.name && !errors.price && !errors.weight && !errors.discount && !errors.packSize;
  const unitPrice =
    parsedSize && price.ok
      ? packUnitPrice(price.value, parsedSize, prefersImperial(settings.weightUnit))
      : null;

  const draft: ItemDraft | null =
    !valid || !price.ok || !discountAmount.ok
      ? null
      : {
          name: form.name.trim() || null,
          unitPriceMinor: price.value,
          pricingMode: form.mode,
          quantity: form.quantity,
          weightUnit: form.mode === 'weight' ? form.weightUnit : null,
          weightMilli,
          discountMinor: discountAmount.value,
          discountPercentBps,
          isTaxable: form.isTaxable,
          categoryId: form.categoryId,
          productId: scan?.productId ?? null,
          barcode: scan?.barcode ?? null,
          listItemId: scan?.listItemId ?? null,
          packSize: showSize ? form.packSize : undefined,
        };

  const lineTotal = draft
    ? lineTotalMinor({ ...draft, quantity: draft.pricingMode === 'each' ? draft.quantity : 1 })
    : null;

  const save = async (andNext: boolean) => {
    setSubmitted(true);
    if (!draft) return;
    setBusy(true);
    try {
      if (editing) await actions.updateItem(editing.id, draft);
      else await actions.addItem(runId, draft);
      haptics.light();
      if (andNext) {
        setForm({ ...blank(), weightUnit: form.weightUnit });
        setSubmitted(false);
        setSuggestions([]);
      } else {
        router.back();
      }
    } catch (e) {
      logger.error('Save item failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing) return;
    try {
      await actions.removeItem(editing.id);
      router.back();
    } catch (e) {
      Alert.alert(t(`errors.${errorCode(e)}`));
    }
  };

  const decimalPad = currencyDigits(currency) > 0 ? 'decimal-pad' : 'number-pad';
  const show = (e: string | null) => (submitted ? e : null);

  return (
    <Screen
      testID="item-editor"
      footer={
        editing ? (
          <Row>
            <Button
              variant="danger"
              icon="trash"
              label={t('item.remove')}
              style={{ flex: 1 }}
              onPress={() => void remove()}
            />
            <Button
              testID="item-save"
              variant="go"
              icon="check"
              label={t('item.save')}
              style={{ flex: 2 }}
              loading={busy}
              onPress={() => void save(false)}
            />
          </Row>
        ) : scan ? (
          <Button
            testID="item-add"
            variant="go"
            icon="cart"
            label={t('item.add')}
            loading={busy}
            onPress={() => void save(false)}
          />
        ) : (
          <Row>
            <Button
              testID="item-add-next"
              variant="secondary"
              label={t('item.addAnother')}
              style={{ flex: 1 }}
              disabled={busy}
              onPress={() => void save(true)}
            />
            <Button
              testID="item-add"
              variant="go"
              icon="cart"
              label={t('item.add')}
              style={{ flex: 1 }}
              loading={busy}
              onPress={() => void save(false)}
            />
          </Row>
        )
      }
    >
      <Stack.Screen options={{ title: editing ? t('item.editTitle') : t('item.addTitle') }} />

      <View style={{ gap: spacing.xs }}>
        <Field
          testID="item-name"
          label={scan ? t('item.nameScan') : t('item.name')}
          placeholder={t('item.namePlaceholder')}
          value={form.name}
          onChangeText={onNameChange}
          autoCapitalize="sentences"
          autoFocus={!!scan && form.name === '' && !submitted}
          error={show(errors.name)}
        />
        {scan ? (
          <View testID="item-scan-info" style={{ gap: spacing.xs }}>
            {scan.barcode ? (
              <Pill tone="blue" icon="scan" label={t('item.scanned', { barcode: scan.barcode })} />
            ) : null}
            {scan.found === 'list' ? (
              <Pill tone="blue" icon="list" label={t('item.fromList')} />
            ) : null}
            <AppText variant="caption" muted>
              {scan.found === 'list'
                ? form.lastPaidAt !== null
                  ? t('item.listPriced')
                  : t('item.listNoPrice')
                : scan.found === 'online'
                  ? t('item.foundOnline')
                  : scan.found === 'saved'
                    ? t('item.foundSaved')
                    : t('item.notFound')}
            </AppText>
          </View>
        ) : null}
        {!editing && !scan && form.name === '' && (usuals.data?.length ?? 0) > 0 ? (
          <View testID="usuals" style={{ gap: spacing.xs }}>
            <AppText variant="caption" muted>
              {t('usuals.title')}
            </AppText>
            <Row style={{ flexWrap: 'wrap' }}>
              {usuals.data?.map((u) => (
                <Chip
                  key={u.productId}
                  testID={`usual-${u.productId}`}
                  icon="repeat"
                  label={u.lastPrice ? `${u.name} · ${money(u.lastPrice.unitPriceMinor)}` : u.name}
                  accessibilityLabel={t('usuals.a11y', {
                    name: u.name,
                    price: u.lastPrice ? money(u.lastPrice.unitPriceMinor) : '',
                  })}
                  onPress={() => pickSuggestion(u)}
                />
              ))}
            </Row>
          </View>
        ) : null}
        {suggestions.map((s) => (
          <Pressable
            key={s.productId}
            onPress={() => pickSuggestion(s)}
            accessibilityRole="button"
            accessibilityLabel={
              s.lastPrice ? `${s.name}, ${money(s.lastPrice.unitPriceMinor)}` : s.name
            }
            style={{
              minHeight: TOUCH,
              justifyContent: 'center',
              paddingHorizontal: spacing.md,
              backgroundColor: colors.surfaceAlt,
              borderRadius: 8,
            }}
          >
            <AppText>
              {s.name}
              {s.lastPrice ? `  ·  ${money(s.lastPrice.unitPriceMinor)}` : ''}
            </AppText>
          </Pressable>
        ))}
      </View>

      <Segmented
        accessibilityLabel={t('item.mode')}
        value={form.mode}
        onChange={(mode) => set({ mode })}
        options={[
          { value: 'each', label: t('item.each') },
          { value: 'weight', label: t('item.weight') },
        ]}
      />

      <View style={{ gap: spacing.xs }}>
        <Field
          testID="item-price"
          label={
            form.mode === 'weight'
              ? t('item.pricePerUnit', { unit: form.weightUnit })
              : t('item.price')
          }
          value={form.price}
          onChangeText={(price) => set({ price, lastPaidAt: null })}
          keyboardType={decimalPad}
          error={show(errors.price)}
          autoFocus={!editing && (!scan || (form.name !== '' && !form.lastPaidAt))}
        />
        {form.lastPaidAt ? (
          <AppText variant="caption" muted>
            {t('item.lastPaid', {
              date: formatDate(form.lastPaidAt, view.run.timeZone, settings.locale),
            })}
          </AppText>
        ) : null}
      </View>

      {showSize ? (
        <View style={{ gap: spacing.xs }}>
          <Field
            testID="item-pack-size"
            label={t('item.packSize')}
            hint={t('item.packSizeHint')}
            placeholder={t('item.packSizePlaceholder')}
            value={form.packSize}
            onChangeText={(packSize) => set({ packSize })}
            autoCapitalize="none"
            error={show(errors.packSize)}
          />
          {unitPrice ? (
            <Pill testID="item-unit-price" tone="blue" icon="ruler" label={unitLabel(unitPrice)} />
          ) : null}
        </View>
      ) : null}

      {form.mode === 'each' ? (
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label">{t('item.quantity')}</AppText>
          <Row>
            <Button
              variant="secondary"
              label="−"
              accessibilityLabel={t('item.decrease')}
              disabled={form.quantity <= 1}
              onPress={() => set({ quantity: Math.max(1, form.quantity - 1) })}
              style={{ width: 64 }}
            />
            <AppText
              testID="item-quantity"
              variant="title"
              style={{ minWidth: 48, textAlign: 'center' }}
            >
              {form.quantity}
            </AppText>
            <Button
              testID="item-qty-plus"
              variant="secondary"
              label="+"
              accessibilityLabel={t('item.increase')}
              disabled={form.quantity >= 999}
              onPress={() => set({ quantity: Math.min(999, form.quantity + 1) })}
              style={{ width: 64 }}
            />
          </Row>
        </View>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Field
            testID="item-weight"
            label={t('item.weightAmount', { unit: form.weightUnit })}
            value={form.weight}
            onChangeText={(weight) => set({ weight })}
            keyboardType="decimal-pad"
            error={show(errors.weight)}
          />
          <Segmented
            accessibilityLabel={t('settings.weightUnit')}
            value={form.weightUnit}
            onChange={(weightUnit) => set({ weightUnit })}
            options={WEIGHT_UNITS.map((u) => ({ value: u, label: u }))}
          />
        </View>
      )}

      <View style={{ gap: spacing.xs }}>
        <AppText variant="label">{t('item.category')}</AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Row>
            <Chip
              label={t('item.noCategory')}
              selected={form.categoryId === null}
              onPress={() => set({ categoryId: null })}
            />
            {(categories.data ?? []).map((c) => (
              <Chip
                key={c.id}
                icon={(c.slug ? CATEGORY_LOOK[c.slug]?.icon : undefined) ?? 'tag'}
                label={c.slug ? t(`categories.${c.slug}`) : c.name}
                accessibilityLabel={c.slug ? t(`categories.${c.slug}`) : c.name}
                selected={form.categoryId === c.id}
                onPress={() => set({ categoryId: c.id, isTaxable: c.defaultTaxable })}
              />
            ))}
          </Row>
        </ScrollView>
      </View>

      <ToggleRow
        label={t('item.taxable')}
        value={form.isTaxable}
        onChange={(isTaxable) => set({ isTaxable })}
      />

      <View style={{ gap: spacing.sm }}>
        <AppText variant="label">{t('item.discount')}</AppText>
        <Segmented
          accessibilityLabel={t('item.discount')}
          value={form.discountKind}
          onChange={(discountKind) => set({ discountKind, discount: '' })}
          options={[
            { value: 'amount', label: t('item.discountAmount') },
            { value: 'percent', label: t('item.discountPercent') },
          ]}
        />
        <Field
          testID="item-discount"
          label={
            form.discountKind === 'percent' ? t('item.discountPercent') : t('item.discountAmount')
          }
          value={form.discount}
          onChangeText={(discount) => set({ discount })}
          keyboardType="decimal-pad"
          error={show(errors.discount)}
        />
      </View>

      {sizesOn && editing?.productId ? (
        <Button
          testID="item-price-history"
          variant="ghost"
          icon="trend"
          label={t('prices.open')}
          onPress={() => {
            const productId = editing.productId;
            if (productId) router.push({ pathname: '/prices/[productId]', params: { productId } });
          }}
        />
      ) : null}

      {lineTotal !== null ? (
        <AppText testID="item-line-total" variant="heading" accessibilityLiveRegion="polite">
          {t('item.lineTotal', { amount: money(lineTotal) })}
        </AppText>
      ) : null}
    </Screen>
  );
}
