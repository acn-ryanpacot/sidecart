import * as runService from '../services/runService';

/** Thin hook facade so screens never import services directly. */
export function useRunActions() {
  return {
    startRun: runService.startRun,
    addItem: runService.addItem,
    updateItem: runService.updateItem,
    removeItem: runService.removeItem,
    finishRun: runService.finishRun,
    abandonRun: runService.abandonRun,
    getBudgetSuggestions: runService.getBudgetSuggestions,
    checkBudgetInflated: runService.checkBudgetInflated,
    suggestProducts: runService.suggestProducts,
    suggestUsuals: runService.suggestUsuals,
    getRunView: runService.getRunView,
  };
}

export type {
  FinishResult,
  ItemDraft,
  ProductSuggestion,
  RunLine,
  RunView,
} from '../services/runService';
