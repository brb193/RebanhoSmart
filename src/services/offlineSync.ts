import { createHandling, completeHandling } from './handlings';
import { saveAnimal, softDeleteAnimal } from './animals';
import { listAnimals } from './animals';
import { listWeighings, saveWeighing } from './weighings';
import { listHandlingData } from './handlings';
import {
  saveOfflineSyncStore,
  type OfflineSyncStore,
} from '../storage/offlineSync';
import { applyOfflineOperation } from './offlineProjection';
import { ConcurrencyConflictError } from './concurrency';

export type PersistOfflineSyncStore = (
  userId: string,
  store: OfflineSyncStore,
  completedOperationId?: string,
) => Promise<void>;

export async function syncOfflineOperations(
  userId: string,
  initialStore: OfflineSyncStore,
  persistStore: PersistOfflineSyncStore = saveOfflineSyncStore,
): Promise<OfflineSyncStore> {
  let store = initialStore;

  for (const operation of [...store.operations]) {
    try {
      if (operation.kind === 'animal.save') {
        const isUpdate = operation.expectedVersion !== null;
        await saveAnimal(
          userId,
          isUpdate ? operation.animalId : null,
          { ...operation.input, photoUri: null },
          operation.expectedVersion,
          operation.animalId,
        );
      } else if (operation.kind === 'animal.delete') {
        await softDeleteAnimal(
          userId,
          operation.animalId,
          operation.expectedVersion,
          operation.deletedAt,
        );
      } else if (operation.kind === 'weighing.create') {
        await saveWeighing(
          userId,
          operation.animalId,
          operation.weight,
          operation.date,
          operation.weighingId,
        );
      } else if (operation.kind === 'handling.create') {
        await createHandling(operation.formData, userId, operation.handlingId);
      } else {
        await completeHandling(
          operation.handlingId,
          operation.performedDate,
          operation.expectedVersion,
        );
      }
    } catch (error: unknown) {
      if (error instanceof ConcurrencyConflictError) {
        throw new ConcurrencyConflictError(error.recordType, error.recordId, operation.id);
      }
      throw error;
    }

    const updatedSnapshot = applyOfflineOperation(
      { ...store, operations: [] },
      operation,
      userId,
    );
    store = {
      ...updatedSnapshot,
      operations: store.operations.filter((queued) => queued.id !== operation.id),
    };
    await persistStore(userId, store, operation.id);
  }

  const animals = await listAnimals(userId);
  const [weighings, handlingData] = await Promise.all([
    listWeighings(userId, animals.map((animal) => animal.id)),
    listHandlingData(userId),
  ]);
  const refreshedStore: OfflineSyncStore = {
    ...store,
    hasRemoteSnapshot: true,
    animals,
    weighings,
    handlingData,
    lastSyncedAt: new Date().toISOString(),
  };
  await persistStore(userId, refreshedStore);
  return refreshedStore;
}
