import { z } from 'zod';

import { toCsv } from '@/domain/text';
import { lineTotalMinor } from '@/domain/lineItems';
import { minorToInputString } from '@/domain/money';
import { evaluateEngagement } from '@/features/levels/services/engagementService';
import { deleteReceiptPhotos } from '@/features/receipt/services/receiptService';
import { migrations } from '@/shared/db/migrations';
import * as backupRepo from '@/shared/db/repositories/backupRepo';
import { seedCategories } from '@/shared/db/repositories/categoriesRepo';
import { clearSyncBookkeeping, getSyncValue } from '@/shared/db/repositories/syncStateRepo';
import { now } from '@/shared/lib/clock';
import { AppError } from '@/shared/lib/errors';
import { notifyDataChanged } from '@/shared/state/dataStore';
import { useSettingsStore } from '@/shared/state/settingsStore';

import { deviceDefaults, loadSettings } from './settingsService';

export const BACKUP_FORMAT_VERSION = 1;

const rowSchema = z.looseObject({ id: z.string().min(1) });
const tableNames = Object.keys(backupRepo.BACKUP_TABLES) as backupRepo.BackupTableName[];

const backupSchema = z.object({
  app: z.literal('sidecart'),
  formatVersion: z.number().int(),
  schemaVersion: z.number().int(),
  exportedAt: z.number(),
  data: z.object(
    Object.fromEntries(tableNames.map((n) => [n, z.array(rowSchema)])) as Record<
      backupRepo.BackupTableName,
      z.ZodArray<typeof rowSchema>
    >,
  ),
});

export type BackupFile = z.infer<typeof backupSchema>;

/** Number of migrations applied by this build: the schema version a backup belongs to. */
export function currentSchemaVersion(): number {
  return migrations.journal.entries.length;
}

export async function buildBackupJson(): Promise<string> {
  const file: BackupFile = {
    app: 'sidecart',
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: currentSchemaVersion(),
    exportedAt: now(),
    data: await backupRepo.dumpAll(),
  };
  return JSON.stringify(file);
}

export function parseBackupJson(text: string): BackupFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError('backupInvalid');
  }
  const result = backupSchema.safeParse(json);
  if (!result.success) throw new AppError('backupInvalid');
  if (
    result.data.formatVersion > BACKUP_FORMAT_VERSION ||
    result.data.schemaVersion > currentSchemaVersion()
  ) {
    throw new AppError('backupNewerVersion');
  }
  return result.data;
}

/** Signed in, a restore or reset would reach the account through sync (DECISIONS: Phase 4b). */
async function requireSignedOut(): Promise<void> {
  if (await getSyncValue('userId')) throw new AppError('signedIn');
}

/** Replaces all local data with the backup. Atomic: on failure nothing changes. */
export async function restoreBackup(text: string): Promise<void> {
  await requireSignedOut();
  const file = parseBackupJson(text);
  try {
    await backupRepo.restoreAll(file.data as backupRepo.BackupData);
  } catch {
    throw new AppError('backupInvalid');
  }
  await seedCategories();
  await loadSettings();
  await evaluateEngagement();
  notifyDataChanged();
}

/** One CSV row per cart item of every completed or abandoned run. */
export async function buildCsv(): Promise<string> {
  const data = await backupRepo.dumpAll();
  const storeNames = new Map(data.stores.map((s) => [s.id, String(s.name)]));
  const runsById = new Map(data.runs.map((r) => [r.id, r]));
  const rows: (string | number | null)[][] = [
    [
      'run_id',
      'date',
      'store',
      'status',
      'currency',
      'budget',
      'actual_total',
      'savings',
      'item',
      'quantity',
      'weight',
      'weight_unit',
      'unit_price',
      'discount',
      'line_total',
    ],
  ];
  for (const item of data.cartItems) {
    if (item.deletedAt !== null) continue;
    const run = runsById.get(String(item.runId));
    if (!run || run.status === 'active' || run.deletedAt !== null) continue;
    const currency = String(run.currency);
    const money = (v: unknown) => (typeof v === 'number' ? minorToInputString(v, currency) : null);
    const line = lineTotalMinor({
      pricingMode: item.pricingMode as 'each' | 'weight',
      unitPriceMinor: Number(item.unitPriceMinor),
      quantity: Number(item.quantity),
      weightMilli: item.weightMilli === null ? null : Number(item.weightMilli),
      discountMinor: Number(item.discountMinor),
      discountPercentBps: item.discountPercentBps === null ? null : Number(item.discountPercentBps),
      isTaxable: Boolean(item.isTaxable),
    });
    rows.push([
      String(run.id),
      String(run.localDate),
      storeNames.get(String(run.storeId)) ?? '',
      String(run.status),
      currency,
      money(run.budgetMinor),
      money(run.actualTotalMinor),
      money(run.savingsMinor),
      item.name === null ? '' : String(item.name),
      item.pricingMode === 'each' ? Number(item.quantity) : null,
      item.weightMilli === null ? null : Number(item.weightMilli) / 1000,
      item.weightUnit === null ? null : String(item.weightUnit),
      money(item.unitPriceMinor),
      money(item.discountMinor),
      minorToInputString(line, currency),
    ]);
  }
  return toCsv(rows);
}

/** Deletes everything and returns the app to first launch. */
export async function resetAllData(): Promise<void> {
  await requireSignedOut();
  await backupRepo.deleteAll();
  await clearSyncBookkeeping();
  deleteReceiptPhotos();
  await seedCategories();
  useSettingsStore.getState().replace(deviceDefaults());
  notifyDataChanged();
}
