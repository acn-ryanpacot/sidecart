import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';

import type { ReceiptReading } from '@/domain/receiptTotal';
import { AppError } from '@/shared/lib/errors';

import {
  readReceipt,
  receiptPhotoUri,
  receiptScanSupported,
  settleReceiptPhoto,
} from '../services/receiptService';

export interface ReceiptScanState {
  reading: ReceiptReading | null;
  photoUri: string | null;
  busy: boolean;
}

/** Takes or picks a receipt photo and reads its total on the phone. */
export function useReceiptScan(currency: string) {
  const [state, setState] = useState<ReceiptScanState>({
    reading: null,
    photoUri: null,
    busy: false,
  });

  const scan = useCallback(
    async (source: 'camera' | 'library'): Promise<ReceiptReading | null> => {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new AppError('permissionDenied');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const uri = result.canceled ? undefined : result.assets[0]?.uri;
      if (!uri) return null;
      setState((s) => ({ ...s, busy: true }));
      try {
        const reading = await readReceipt(uri, currency);
        setState({ reading, photoUri: uri, busy: false });
        return reading;
      } catch (e) {
        setState((s) => ({ ...s, busy: false }));
        throw e;
      }
    },
    [currency],
  );

  /** After checkout: keep the photo if the setting is on, otherwise discard it. */
  const settle = useCallback(
    async (runId: string) => {
      if (state.photoUri) await settleReceiptPhoto(runId, state.photoUri);
    },
    [state.photoUri],
  );

  return { ...state, scan, settle, supported: receiptScanSupported() };
}

export { receiptPhotoUri };
