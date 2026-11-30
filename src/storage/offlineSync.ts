import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AnimalInput } from '../components/AnimalRegistrationScreen';
import type { HandlingFormData } from '../components/HandlingRegistrationScreen';
import type { AnimalRecord } from '../services/animals';
import type { RemoteHandlingData } from '../services/handlings';
import type { WeighingRecord } from '../services/weighings';

const STORAGE_KEY_PREFIX = 'rebanho-smart.remote-cache.v1';

export type OfflineOperation =
  | {
      id: string;
      kind: 'animal.save';
      animalId: string;
      expectedVersion: number | null;
      input: Omit<AnimalInput, 'photoUri'>;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'animal.delete';
      animalId: string;
      expectedVersion: number;
      deletedAt: string;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'weighing.create';
      weighingId: string;
      animalId: string;
      weight: number;
      date: string;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'handling.create';
      handlingId: string;
      formData: HandlingFormData;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'handling.complete';
      handlingId: string;
      expectedVersion: number;
      performedDate: string;
      createdAt: string;
    };

export interface OfflineSyncStore {
  version: 2;
  hasRemoteSnapshot: boolean;
  animals: AnimalRecord[];
  weighings: WeighingRecord[];
  handlingData: RemoteHandlingData;
  operations: OfflineOperation[];
  lastSyncedAt: string | null;
}

export function createEmptyOfflineSyncStore(): OfflineSyncStore {
  return {
    version: 2,
    hasRemoteSnapshot: false,
    animals: [],
    weighings: [],
    handlingData: { handlings: [], participants: [] },
    operations: [],
    lastSyncedAt: null,
  };
}

export async function loadOfflineSyncStore(userId: string): Promise<OfflineSyncStore> {
  const savedStore = await AsyncStorage.getItem(getStorageKey(userId));
  if (savedStore === null) return createEmptyOfflineSyncStore();

  const parsedStore: unknown = JSON.parse(savedStore);
  if (!isOfflineSyncStore(parsedStore)) {
    throw new Error('O cache de sincronização está em um formato inválido.');
  }

  const normalizedStore = normalizeOfflineSyncStore(parsedStore);
  const normalizedJson = JSON.stringify(normalizedStore);
  if (normalizedJson !== savedStore) {
    await AsyncStorage.setItem(getStorageKey(userId), normalizedJson);
  }
  return normalizedStore;
}

export async function saveOfflineSyncStore(
  userId: string,
  store: OfflineSyncStore,
): Promise<void> {
  await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(store));
}

function getStorageKey(userId: string): string {
  if (!userId) throw new Error('Não é possível acessar o cache sem um usuário autenticado.');
  return `${STORAGE_KEY_PREFIX}.${userId}`;
}

function isOfflineSyncStore(value: unknown): value is OfflineSyncStore {
  if (!value || typeof value !== 'object') return false;
  const store = value as Record<string, unknown>;
  const handlingData = store.handlingData;
  if (!handlingData || typeof handlingData !== 'object') return false;
  const handlingRecords = handlingData as Record<string, unknown>;

  return (store.version === 1 || store.version === 2)
    && typeof store.hasRemoteSnapshot === 'boolean'
    && Array.isArray(store.animals)
    && Array.isArray(store.weighings)
    && Array.isArray(handlingRecords.handlings)
    && Array.isArray(handlingRecords.participants)
    && Array.isArray(store.operations)
    && store.operations.every(isOfflineOperation)
    && (typeof store.lastSyncedAt === 'string' || store.lastSyncedAt === null);
}

function isOfflineOperation(value: unknown): value is OfflineOperation {
  if (!value || typeof value !== 'object') return false;
  const operation = value as Record<string, unknown>;
  if (typeof operation.id !== 'string' || typeof operation.createdAt !== 'string') return false;

  if (operation.kind === 'animal.save') {
    const input = operation.input;
    return typeof operation.animalId === 'string'
      && (operation.expectedVersion === undefined
        || operation.expectedVersion === null
        || isPositiveVersion(operation.expectedVersion))
      && input !== null
      && typeof input === 'object'
      && !Array.isArray(input)
      && typeof (input as Record<string, unknown>).tagNumber === 'string';
  }
  if (operation.kind === 'animal.delete') {
    return typeof operation.animalId === 'string'
      && (operation.expectedVersion === undefined || isPositiveVersion(operation.expectedVersion))
      && typeof operation.deletedAt === 'string';
  }
  if (operation.kind === 'weighing.create') {
    return typeof operation.weighingId === 'string'
      && typeof operation.animalId === 'string'
      && typeof operation.weight === 'number'
      && typeof operation.date === 'string';
  }
  if (operation.kind === 'handling.create') {
    const formData = operation.formData;
    if (!formData || typeof formData !== 'object' || Array.isArray(formData)) return false;
    const form = formData as Record<string, unknown>;
    return typeof operation.handlingId === 'string'
      && typeof form.type === 'string'
      && typeof form.scope === 'string'
      && Array.isArray(form.targetAnimalIds)
      && typeof form.scheduledDate === 'string'
      && typeof form.status === 'string'
      && typeof form.notes === 'string';
  }
  return operation.kind === 'handling.complete'
    && typeof operation.handlingId === 'string'
    && (operation.expectedVersion === undefined || isPositiveVersion(operation.expectedVersion))
    && typeof operation.performedDate === 'string';
}

function normalizeOfflineSyncStore(store: OfflineSyncStore): OfflineSyncStore {
  const animals = store.animals.map((animal) => ({
    ...animal,
    version: isPositiveVersion(animal.version) ? animal.version : 1,
  }));
  const handlings = store.handlingData.handlings.map((handling) => ({
    ...handling,
    version: isPositiveVersion(handling.version) ? handling.version : 1,
  }));
  const animalVersions = new Map(animals.map((animal) => [animal.id, animal.version]));
  const handlingVersions = new Map(handlings.map((handling) => [handling.id, handling.version]));

  const operations = store.operations.map((operation): OfflineOperation => {
    if (operation.kind === 'animal.save') {
      const expectedVersion = operation.expectedVersion === null
        || isPositiveVersion(operation.expectedVersion)
        ? operation.expectedVersion
        : animalVersions.get(operation.animalId) ?? null;
      animalVersions.set(operation.animalId, (expectedVersion ?? 0) + 1);
      return { ...operation, expectedVersion };
    }

    if (operation.kind === 'animal.delete') {
      const expectedVersion = isPositiveVersion(operation.expectedVersion)
        ? operation.expectedVersion
        : animalVersions.get(operation.animalId) ?? 1;
      animalVersions.delete(operation.animalId);
      return { ...operation, expectedVersion };
    }

    if (operation.kind === 'handling.create') {
      handlingVersions.set(operation.handlingId, 1);
      return operation;
    }

    if (operation.kind === 'handling.complete') {
      const expectedVersion = isPositiveVersion(operation.expectedVersion)
        ? operation.expectedVersion
        : handlingVersions.get(operation.handlingId) ?? 1;
      handlingVersions.set(operation.handlingId, expectedVersion + 1);
      return { ...operation, expectedVersion };
    }

    return operation;
  });

  return {
    ...store,
    version: 2,
    animals,
    handlingData: { ...store.handlingData, handlings },
    operations,
  };
}

function isPositiveVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}
