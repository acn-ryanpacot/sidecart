import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatBps } from '@/shared/format';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { useMoney } from '@/shared/hooks/useMoney';
import { haptics } from '@/shared/lib/haptics';

import * as runService from '../services/runService';

export interface AlertNotice {
  id: number;
  thresholdBps: number;
  over: boolean;
}

/** Run screen state: the live view, budget alerts, put-back with undo. */
export function useRun(runId: string) {
  const { t } = useTranslation();
  const money = useMoney();
  const view = useAsyncData(() => runService.getRunView(runId), [runId]);
  const [alert, setAlert] = useState<AlertNotice | null>(null);
  const [undoItem, setUndoItem] = useState<{ ids: string[]; name: string } | null>(null);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (alertTimer.current) clearTimeout(alertTimer.current);
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

  const handleResult = useCallback(
    (result: runService.MutationResult) => {
      const { remainingMinor } = result.view;
      AccessibilityInfo.announceForAccessibility(
        remainingMinor >= 0
          ? t('run.announceRemaining', { amount: money(remainingMinor) })
          : t('run.announceOver', { amount: money(-remainingMinor) }),
      );
      const top = result.newlyCrossed[result.newlyCrossed.length - 1];
      if (top !== undefined) {
        const over = result.view.level === 'over';
        haptics.warning();
        setAlert({ id: Date.now(), thresholdBps: top, over });
        AccessibilityInfo.announceForAccessibility(
          over ? t('run.alertOver') : t('run.alertBanner', { pct: formatBps(top) }),
        );
        if (alertTimer.current) clearTimeout(alertTimer.current);
        alertTimer.current = setTimeout(() => setAlert(null), 4000);
      }
    },
    [money, t],
  );

  const removeItem = useCallback(
    async (itemId: string, name: string) => {
      const result = await runService.removeItem(itemId);
      haptics.light();
      handleResult(result);
      setUndoItem({ ids: [itemId], name });
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndoItem(null), 5000);
    },
    [handleResult],
  );

  /** F2: puts back several lines at once; one undo restores them all. */
  const putBack = useCallback(
    async (itemIds: string[], label: string) => {
      let last: runService.MutationResult | null = null;
      for (const id of itemIds) last = await runService.removeItem(id);
      haptics.light();
      if (last) handleResult(last);
      setUndoItem({ ids: itemIds, name: label });
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndoItem(null), 5000);
    },
    [handleResult],
  );

  const undoRemove = useCallback(async () => {
    if (!undoItem) return;
    setUndoItem(null);
    let last: runService.MutationResult | null = null;
    for (const id of undoItem.ids) last = await runService.restoreItem(id);
    if (last) handleResult(last);
  }, [undoItem, handleResult]);

  const setCoupon = useCallback(
    async (couponMinor: number) => handleResult(await runService.setCoupon(runId, couponMinor)),
    [runId, handleResult],
  );

  return { ...view, alert, undoItem, removeItem, putBack, undoRemove, setCoupon, handleResult };
}
