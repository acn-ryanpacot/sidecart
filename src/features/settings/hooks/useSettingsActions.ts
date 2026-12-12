import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { shareTextFile, pickTextFile } from '@/shared/lib/files';
import { localDateKey } from '@/domain/time';
import { deviceTimeZone, now } from '@/shared/lib/clock';

import * as backupService from '../services/backupService';
import { updateSettings } from '../services/settingsService';
import * as storeService from '../services/storeService';

export function useStores() {
  return useAsyncData(storeService.listStores, []);
}

export function useStore(storeId: string | null) {
  return useAsyncData(
    () => (storeId ? storeService.getStore(storeId) : Promise.resolve(undefined)),
    [storeId],
  );
}

const stamp = () => localDateKey(now(), deviceTimeZone());

export function useSettingsActions() {
  return {
    updateSettings,
    createStore: storeService.createStore,
    updateStore: storeService.updateStore,
    deleteStore: storeService.deleteStore,
    setDefaultStore: storeService.setDefaultStore,
    exportCsv: async () =>
      shareTextFile(`sidecart-runs-${stamp()}.csv`, await backupService.buildCsv(), 'text/csv'),
    exportBackup: async () =>
      shareTextFile(
        `sidecart-backup-${stamp()}.json`,
        await backupService.buildBackupJson(),
        'application/json',
      ),
    /** Returns false when the user cancelled the picker. */
    importBackup: async (): Promise<boolean> => {
      const text = await pickTextFile();
      if (text === null) return false;
      await backupService.restoreBackup(text);
      return true;
    },
    resetAllData: backupService.resetAllData,
  };
}
