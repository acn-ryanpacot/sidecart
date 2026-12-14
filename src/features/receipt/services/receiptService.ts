import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';

import { currencyDigits } from '@/domain/money';
import { readReceiptTotal, type ReceiptReading } from '@/domain/receiptTotal';
import { requireFeature } from '@/features/levels/services/engagementService';
import { AppError } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { currentSettings } from '@/shared/state/settingsStore';

/**
 * Level 5 receipt scan. Text is read on the phone by ML Kit (Android) or
 * Vision (iOS) through expo-text-extractor; nothing leaves the device.
 *
 * The native module is looked up optionally: Expo Go and the web don't
 * include it, and the app must keep working there.
 */
interface TextExtractor {
  isSupported: boolean;
  extractTextFromImage(uri: string): Promise<string[]>;
}

let extractor: TextExtractor | null | undefined;

function getExtractor(): TextExtractor | null {
  if (extractor === undefined) {
    try {
      extractor = requireOptionalNativeModule<TextExtractor>('ExpoTextExtractor');
    } catch {
      extractor = null;
    }
  }
  return extractor;
}

/** True when this build can read text from photos (not Expo Go or the web). */
export function receiptScanSupported(): boolean {
  return getExtractor()?.isSupported === true;
}

/** Reads the total from a receipt photo. Throws when the photo has no readable text. */
export async function readReceipt(imageUri: string, currency: string): Promise<ReceiptReading> {
  await requireFeature('receiptScan');
  const ocr = getExtractor();
  if (!ocr?.isSupported) throw new AppError('needsInstalledApp');
  let blocks: string[];
  try {
    blocks = await ocr.extractTextFromImage(imageUri);
  } catch (error) {
    logger.warn('Receipt text recognition failed', error);
    throw new AppError('receiptUnreadable');
  }
  const reading = readReceiptTotal(blocks, currencyDigits(currency));
  if (reading.lines.length === 0) throw new AppError('receiptUnreadable');
  return reading;
}

function receiptsDir(): Directory {
  return new Directory(Paths.document, 'receipts');
}

function receiptFile(runId: string): File {
  return new File(receiptsDir(), `${runId}.jpg`);
}

/**
 * Keeps the photo for a finished run when "Keep receipt photos" is on.
 * Otherwise (and always for the temporary copy) the photo is discarded.
 */
export async function settleReceiptPhoto(runId: string, imageUri: string): Promise<void> {
  const temp = new File(imageUri);
  try {
    if (currentSettings().keepReceiptPhotos) {
      const dir = receiptsDir();
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const target = receiptFile(runId);
      if (target.exists) target.delete();
      await temp.copy(target);
    }
  } catch (error) {
    logger.warn('Could not keep the receipt photo', error);
  } finally {
    try {
      if (temp.exists) temp.delete();
    } catch {
      // The picker's cache copy; the OS clears it eventually.
    }
  }
}

/** The kept receipt photo for a run, if there is one. */
export function receiptPhotoUri(runId: string): string | null {
  try {
    const file = receiptFile(runId);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

/** Deletes every kept receipt photo (used by "Delete all data"). */
export function deleteReceiptPhotos(): void {
  try {
    const dir = receiptsDir();
    if (dir.exists) dir.delete();
  } catch (error) {
    logger.warn('Could not delete receipt photos', error);
  }
}
