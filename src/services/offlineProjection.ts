import type { AnimalInput } from '../components/AnimalRegistrationScreen';
import {
  createAnimalRecordDraft,
  type AnimalRecord,
} from './animals';
import { createHandlingDraft, type HandlingRecord } from './handlings';
import { createWeighingRecordDraft, type WeighingRecord } from './weighings';
import type { OfflineOperation, OfflineSyncStore } from '../storage/offlineSync';

export function applyOfflineOperations(store: OfflineSyncStore, userId: string): OfflineSyncStore {
  let visibleStore = copyStore(store);

  for (const operation of store.operations) {
    visibleStore = applyOfflineOperation(visibleStore, operation, userId);
  }

  return { ...visibleStore, operations: store.operations };
}

export function applyOfflineOperation(
  store: OfflineSyncStore,
  operation: OfflineOperation,
  userId: string,
): OfflineSyncStore {
  const visibleStore = copyStore(store);

  if (operation.kind === 'animal.save') {
    const input: AnimalInput = { ...operation.input, photoUri: null };
    const animal = createAnimalRecordDraft(
      userId,
      operation.animalId,
      input,
      operation.expectedVersion === null ? 1 : operation.expectedVersion + 1,
    );
    visibleStore.animals = replaceAnimal(visibleStore.animals, animal);
  } else if (operation.kind === 'animal.delete') {
    visibleStore.animals = visibleStore.animals.filter((animal) => animal.id !== operation.animalId);
  } else if (operation.kind === 'weighing.create') {
    const weighing = createWeighingRecordDraft(
      userId,
      operation.animalId,
      operation.weight,
      operation.date,
      operation.weighingId,
      operation.createdAt,
    );
    visibleStore.weighings = replaceWeighing(visibleStore.weighings, weighing);
  } else if (operation.kind === 'handling.create') {
    const { handling, participants } = createHandlingDraft(
      userId,
      operation.handlingId,
      operation.formData,
    );
    visibleStore.handlingData = {
      handlings: replaceHandling(visibleStore.handlingData.handlings, handling),
      participants: [
        ...visibleStore.handlingData.participants.filter((item) => item.handling_id !== handling.id),
        ...participants,
      ],
    };
  } else {
    visibleStore.handlingData = {
      handlings: visibleStore.handlingData.handlings.map((handling) =>
        handling.id === operation.handlingId
          ? {
            ...handling,
            status: 'completed',
            performed_date: operation.performedDate,
            version: operation.expectedVersion + 1,
          }
          : handling,
      ),
      participants: visibleStore.handlingData.participants.map((participant) =>
        participant.handling_id === operation.handlingId && participant.status === 'pending'
          ? { ...participant, status: 'completed', performed_date: operation.performedDate }
          : participant,
      ),
    };
  }

  return visibleStore;
}

function copyStore(store: OfflineSyncStore): OfflineSyncStore {
  return {
    ...store,
    animals: [...store.animals],
    weighings: [...store.weighings],
    handlingData: {
      handlings: [...store.handlingData.handlings],
      participants: [...store.handlingData.participants],
    },
  };
}

function replaceAnimal(animals: AnimalRecord[], animal: AnimalRecord): AnimalRecord[] {
  return [
    ...animals.filter((item) => item.id !== animal.id),
    animal,
  ];
}

function replaceWeighing(weighings: WeighingRecord[], weighing: WeighingRecord): WeighingRecord[] {
  return [weighing, ...weighings.filter((item) => item.id !== weighing.id)];
}

function replaceHandling(
  handlings: HandlingRecord[],
  handling: HandlingRecord,
): HandlingRecord[] {
  return [handling, ...handlings.filter((item) => item.id !== handling.id)];
}
