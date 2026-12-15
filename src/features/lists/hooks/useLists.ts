import { useAsyncData } from '@/shared/hooks/useAsyncData';

import * as listsService from '../services/listsService';

export function useLists() {
  return useAsyncData(listsService.getLists, []);
}

export function useListDetail(id: string) {
  return useAsyncData(() => listsService.getListDetail(id), [id]);
}

export function useListActions() {
  return {
    createList: listsService.createList,
    updateList: listsService.updateList,
    deleteList: listsService.deleteList,
    addItem: listsService.addListItem,
    setQuantity: listsService.setListItemQuantity,
    toggleItem: listsService.toggleListItem,
    removeItem: listsService.removeListItem,
    moveItem: listsService.moveListItem,
  };
}
