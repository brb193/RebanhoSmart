import { useFonts } from '@expo-google-fonts/inter';
import { StatusBar } from 'expo-status-bar';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { useEffect, useRef, useState } from 'react';
// Import only local notification APIs; the package root also initializes remote push registration.
import {
  addNotificationResponseReceivedListener,
  clearLastNotificationResponseAsync,
  getLastNotificationResponseAsync,
} from 'expo-notifications/build/NotificationsEmitter';
import { setNotificationHandler } from 'expo-notifications/build/NotificationsHandler';
import type { NotificationResponse } from 'expo-notifications/build/Notifications.types';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';

import { AuthScreen } from './src/components/AuthScreen';
import { AnimalRegistrationScreen, type AnimalInput } from './src/components/AnimalRegistrationScreen';
import { DashboardScreen } from './src/components/DashboardScreen';
import { AnimalListScreen, type Animal } from './src/components/AnimalListScreen';
import {
  AnimalProfileScreen,
  type AnimalProfile,
  type HistoryItem,
} from './src/components/AnimalProfileScreen';
import { SmartConsultationScreen } from './src/components/SmartConsultationScreen';
import { AlertsScreen, type AlertItem } from './src/components/AlertsScreen';
import type { ListLoadStatus } from './src/components/ListLoadState';
import { SystemStateCatalogScreen } from './src/components/SystemStateCatalogScreen';
import {
  HandlingRegistrationScreen,
  type HandlingAnimal,
  type HandlingFormData,
  type HandlingType,
} from './src/components/HandlingRegistrationScreen';
import { loadLocalAppData, saveLocalAppData, type LocalAppData } from './src/storage/localData';
import {
  createEmptyOfflineSyncStore,
  loadOfflineSyncStore,
  saveOfflineSyncStore,
  type OfflineOperation,
  type OfflineSyncStore,
} from './src/storage/offlineSync';
import { applyOfflineOperations } from './src/services/offlineProjection';
import { getSupabaseClient } from './src/lib/supabase';
import { askSmartConsultation } from './src/services/consultation';
import {
  ensureUserProfile,
  registerWithEmail,
  signInWithEmail,
  signOut,
} from './src/services/auth';
import {
  createAnimalRecordDraft,
  listAnimals,
  saveAnimal as saveRemoteAnimal,
  softDeleteAnimal,
  type AnimalRecord,
} from './src/services/animals';
import {
  createWeighingRecordDraft,
  listWeighings,
  saveWeighing,
  type WeighingRecord,
} from './src/services/weighings';
import {
  completeHandling,
  createHandling,
  createHandlingDraft,
  listHandlingData,
  type HandlingParticipantRecord,
  type HandlingRecord,
  type RemoteHandlingData,
} from './src/services/handlings';
import { syncOfflineOperations } from './src/services/offlineSync';
import { isNetworkUnavailable } from './src/services/network';
import { ConcurrencyConflictError } from './src/services/concurrency';
import {
  clearHandlingNotifications,
  getHandlingNotificationPermissionStatus,
  requestHandlingNotificationPermission,
  syncHandlingNotifications,
  type NotificationPermissionStatus,
} from './src/services/notifications';
import { colors } from './src/theme';

type AppScreen = 'auth' | 'dashboard' | 'animals' | 'animal-registration' | 'animal-profile' | 'handling-registration' | 'smart-consultation' | 'alerts' | 'system-state-catalog';

setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function loadRemoteAppData(userId: string): Promise<{
  animals: AnimalRecord[];
  weighings: WeighingRecord[];
  handlingData: RemoteHandlingData;
}> {
  const animals = await listAnimals(userId);
  const [weighings, handlingData] = await Promise.all([
    listWeighings(userId, animals.map((animal) => animal.id)),
    listHandlingData(userId),
  ]);
  return { animals, weighings, handlingData };
}

function getSafeLoadErrorDiagnostic(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Erro sem detalhes disponíveis.';

  if (isNetworkUnavailable(error)) {
    return 'Sem acesso ao Supabase: falha de rede ou DNS. A fila local foi mantida.';
  }

  const value = error as Record<string, unknown>;
  const name = typeof value.name === 'string' ? value.name : 'Erro desconhecido';
  const status = typeof value.status === 'number' ? value.status : null;
  const code = typeof value.code === 'string' && /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(value.code)
    ? value.code
    : null;

  if (status === 0) return 'Falha de transporte Supabase (sem resposta HTTP).';
  if (status !== null) return `Falha HTTP ${status}${code ? ` (código ${code})` : ''}.`;
  if (code) return `Falha ao carregar dados (código ${code}).`;
  if (error instanceof Error) {
    if (
      error.message === 'Falha de transporte ao consultar pesagens. O app não recebeu uma resposta HTTP válida.'
      || /^Resposta inválida ao consultar pesagens: esperado array, recebido (?:null|objeto com \d+ campos|string|number|boolean|undefined) \(HTTP \d{3}\)\.$/.test(error.message)
      || /^Falha HTTP \d{3} ao consultar pesagens(?: \(código (?:[A-Z0-9]{5}|PGRST\d{3})\))?\.$/.test(error.message)
    ) {
      return error.message;
    }
  }
  return `Falha ao carregar dados (${name}).`;
}

function showDirectConcurrencyConflict(onRefresh: () => void, onCancel: () => void = () => {}) {
  Alert.alert(
    'Registro alterado em outra sessão',
    'Sua alteração não foi salva. Atualize os dados antes de editar novamente.',
    [
      { text: 'Cancelar', style: 'cancel', onPress: onCancel },
      { text: 'Atualizar dados', onPress: onRefresh },
    ],
  );
}

function isOperationForConflict(
  operation: OfflineOperation,
  conflict: ConcurrencyConflictError,
): boolean {
  if (conflict.recordType === 'animal') {
    return (operation.kind === 'animal.save' || operation.kind === 'animal.delete')
      && operation.animalId === conflict.recordId;
  }

  return operation.kind === 'handling.complete'
    && operation.handlingId === conflict.recordId;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const [screen, setScreen] = useState<AppScreen>('auth');
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authInitializationError, setAuthInitializationError] = useState<string | null>(null);
  const [authRetryToken, setAuthRetryToken] = useState(0);
  const [editingAnimal, setEditingAnimal] = useState<AnimalInput | undefined>();
  const [selectedAnimalId, setSelectedAnimalId] = useState<string | null>(null);
  const [localData, setLocalData] = useState<LocalAppData | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [syncConflict, setSyncConflict] = useState<ConcurrencyConflictError | null>(null);
  const [listLoadStatus, setListLoadStatus] = useState<ListLoadStatus>('ready');
  const [listRetryToken, setListRetryToken] = useState(0);
  const [remoteAnimals, setRemoteAnimals] = useState<AnimalRecord[]>([]);
  const [remoteWeighings, setRemoteWeighings] = useState<WeighingRecord[]>([]);
  const [remoteHandlingData, setRemoteHandlingData] = useState<RemoteHandlingData>({
    handlings: [],
    participants: [],
  });
  const [offlineStore, setOfflineStore] = useState<OfflineSyncStore | null>(null);
  const [isNetworkConnected, setIsNetworkConnected] = useState<boolean | null>(null);
  const dataRef = useRef<LocalAppData | null>(null);
  const offlineStoreRef = useRef<OfflineSyncStore | null>(null);
  const networkConnectedRef = useRef<boolean | null>(null);
  const dataUserIdRef = useRef<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const offlineWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const offlineSyncInProgressRef = useRef(false);
  const refreshRequestedDuringSyncRef = useRef(false);
  const syncConflictRef = useRef<ConcurrencyConflictError | null>(null);
  const [syncErrorDiagnostic, setSyncErrorDiagnostic] = useState<string | null>(null);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [notificationPermissionStatus, setNotificationPermissionStatus] =
    useState<NotificationPermissionStatus>('undetermined');
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationResponseVersion, setNotificationResponseVersion] = useState(0);
  const pendingNotificationRef = useRef<{ handlingId: string; userId: string } | null>(null);
  const lastNotificationResponseIdRef = useRef<string | null>(null);
  const [fontsLoaded] = useFonts({
    Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
    Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
    Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
    Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
  });

  function updateAuthSession(session: Session | null) {
    if (activeUserIdRef.current !== (session?.user.id ?? null)) {
      setSyncError(false);
      setSyncErrorDiagnostic(null);
      setSyncConflict(null);
      syncConflictRef.current = null;
    }
    activeUserIdRef.current = session?.user.id ?? null;
    setAuthSession(session);
  }

  function isNetworkCurrentlyOffline(): boolean {
    return networkConnectedRef.current === false || isNetworkConnected === false;
  }

  useEffect(() => {
    let active = true;

    async function refreshPermissionStatus() {
      try {
        const status = await getHandlingNotificationPermissionStatus();
        if (active) setNotificationPermissionStatus(status);
      } catch (error: unknown) {
        console.error('Não foi possível verificar a permissão de notificações.', error);
        if (active) setNotificationError('Não foi possível verificar as notificações do aparelho.');
      }
    }

    void refreshPermissionStatus();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermissionStatus();
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;

    function handleNotificationResponse(response: NotificationResponse) {
      const responseId = response.notification.request.identifier;
      if (lastNotificationResponseIdRef.current === responseId) return;
      lastNotificationResponseIdRef.current = responseId;

      const { handlingId, userId } = response.notification.request.content.data;
      if (typeof handlingId === 'string' && typeof userId === 'string') {
        pendingNotificationRef.current = { handlingId, userId };
        setNotificationResponseVersion((current) => current + 1);
      }

      void clearLastNotificationResponseAsync().catch((error: unknown) => {
        console.warn('Não foi possível limpar a resposta da notificação.', error);
      });
    }

    const subscription = addNotificationResponseReceivedListener(
      handleNotificationResponse,
    );
    void getLastNotificationResponseAsync()
      .then((response) => {
        if (active && response) handleNotificationResponse(response);
      })
      .catch((error: unknown) => {
        console.warn('Não foi possível recuperar a notificação aberta.', error);
      });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  function displayOfflineStore(userId: string, store: OfflineSyncStore) {
    offlineStoreRef.current = store;
    setOfflineStore(store);
    const visibleStore = applyOfflineOperations(store, userId);
    setRemoteAnimals(visibleStore.animals);
    setRemoteWeighings(visibleStore.weighings);
    setRemoteHandlingData(visibleStore.handlingData);
  }

  function updateOfflineStore(
    userId: string,
    update: (current: OfflineSyncStore) => OfflineSyncStore,
  ): Promise<boolean> {
    const operation = offlineWriteQueueRef.current.then(async () => {
      const current = offlineStoreRef.current;
      if (!current || activeUserIdRef.current !== userId) return false;

      const next = update(current);
      await saveOfflineSyncStore(userId, next);
      if (activeUserIdRef.current !== userId) return false;
      displayOfflineStore(userId, next);
      return true;
    });

    const result = operation.catch((error: unknown) => {
      console.error('Não foi possível salvar o cache e a fila de sincronização.', error);
      Alert.alert(
        'Não foi possível salvar',
        'A alteração não foi gravada no aparelho. Tente novamente.',
      );
      return false;
    });
    offlineWriteQueueRef.current = result.then(() => undefined);
    return result;
  }

  async function enqueueOfflineOperation(
    userId: string,
    operation: OfflineOperation,
  ): Promise<boolean> {
    const saved = await updateOfflineStore(userId, (current) => ({
      ...current,
      operations: [...current.operations, operation],
    }));
    if (saved && networkConnectedRef.current === true) {
      if (offlineSyncInProgressRef.current) {
        refreshRequestedDuringSyncRef.current = true;
      } else {
        void refreshRemoteData(userId);
      }
    }
    return saved;
  }

  async function refreshRemoteData(userId: string): Promise<boolean> {
    if (activeUserIdRef.current !== userId || syncConflictRef.current) return false;
    if (offlineSyncInProgressRef.current) {
      refreshRequestedDuringSyncRef.current = true;
      return false;
    }
    const initialStore = offlineStoreRef.current;
    if (!initialStore) return false;

    refreshRequestedDuringSyncRef.current = false;
    offlineSyncInProgressRef.current = true;
    let completed = false;
    const initialOperationIds = new Set(initialStore.operations.map((operation) => operation.id));
    try {
      if (initialStore.operations.length > 0) {
        await syncOfflineOperations(
          userId,
          initialStore,
          async (targetUserId, nextStore) => {
            const persisted = await updateOfflineStore(targetUserId, (current) => {
              const operationsAddedDuringSync = current.operations.filter(
                (operation) => !initialOperationIds.has(operation.id),
              );
              return {
                ...nextStore,
                operations: [...nextStore.operations, ...operationsAddedDuringSync],
              };
            });
            if (!persisted) throw new Error('Não foi possível persistir o progresso da sincronização.');
          },
        );
        if (activeUserIdRef.current !== userId) return false;
      } else {
        const remoteData = await loadRemoteAppData(userId);
        const persisted = await updateOfflineStore(userId, (current) => ({
          ...current,
          ...remoteData,
          hasRemoteSnapshot: true,
          lastSyncedAt: new Date().toISOString(),
        }));
        if (!persisted) return false;
      }

      setLoadError(false);
      setSyncError(false);
      setSyncErrorDiagnostic(null);
      setSyncConflict(null);
      setListLoadStatus('ready');
      completed = true;
      return true;
    } catch (error: unknown) {
      const diagnostic = getSafeLoadErrorDiagnostic(error);
      console.warn('Não foi possível sincronizar os dados do Supabase.', diagnostic);
      if (activeUserIdRef.current !== userId) return false;
      const currentStore = offlineStoreRef.current;
      const canUseCachedData = Boolean(
        currentStore && (currentStore.hasRemoteSnapshot || currentStore.operations.length > 0),
      );
      setSyncError(Boolean(currentStore?.operations.length));
      setSyncErrorDiagnostic(diagnostic);
      setLoadError(!canUseCachedData);
      setListLoadStatus(canUseCachedData ? 'ready' : 'error');
      if (error instanceof ConcurrencyConflictError && error.operationId) {
        syncConflictRef.current = error;
        setSyncConflict(error);
        Alert.alert(
          'Registro alterado em outra sessão',
          'Uma alteração pendente não foi enviada porque o registro mudou em outra sessão. Atualizar descarta as alterações pendentes desse registro e carrega a versão remota.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Atualizar dados', onPress: () => void resolveOfflineConflict(userId) },
          ],
        );
      }
      return false;
    } finally {
      offlineSyncInProgressRef.current = false;
      if (
        ((completed && (offlineStoreRef.current?.operations.length ?? 0) > 0)
          || refreshRequestedDuringSyncRef.current)
        && networkConnectedRef.current === true
        && activeUserIdRef.current === userId
      ) {
        refreshRequestedDuringSyncRef.current = false;
        setTimeout(() => void refreshRemoteData(userId), 0);
      }
    }
  }

  async function resolveOfflineConflict(userId: string): Promise<void> {
    const conflict = syncConflictRef.current;
    if (!conflict || activeUserIdRef.current !== userId) return;

    const persisted = await updateOfflineStore(userId, (current) => ({
      ...current,
      operations: current.operations.filter(
        (operation) => !isOperationForConflict(operation, conflict),
      ),
    }));
    if (!persisted) return;

    syncConflictRef.current = null;
    setSyncConflict(null);
    setSyncError(false);
    setSyncErrorDiagnostic(null);
    const refreshed = await refreshRemoteData(userId);
    if (refreshed && screen === 'animal-registration' && conflict.recordType === 'animal') {
      setEditingAnimal(undefined);
      const animalStillExists = offlineStoreRef.current?.animals.some(
        (animal) => animal.id === conflict.recordId,
      );
      if (animalStillExists) {
        setScreen('animal-profile');
      } else {
        setSelectedAnimalId(null);
        setScreen('animals');
      }
    }
  }

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    async function restoreSession() {
      try {
        const client = getSupabaseClient();
        const subscription = client.auth.onAuthStateChange((event, session) => {
          if (!isMounted) return;
          updateAuthSession(session);
          if (event === 'SIGNED_OUT' || !session) {
            setScreen('auth');
            setSelectedAnimalId(null);
            setEditingAnimal(undefined);
          }
        });
        unsubscribe = () => subscription.data.subscription.unsubscribe();

        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (data.session) {
          try {
            await ensureUserProfile(data.session);
          } catch (profileError: unknown) {
            if (!isNetworkUnavailable(profileError)) throw profileError;
            console.warn('O perfil será verificado quando a conexão voltar.');
          }
        }
        if (!isMounted) return;

        updateAuthSession(data.session);
        setScreen(data.session ? 'dashboard' : 'auth');
        setAuthInitializationError(null);
      } catch (error: unknown) {
        console.error('Não foi possível restaurar a sessão do Supabase.', error);
        if (isMounted) {
          setAuthInitializationError(
            error instanceof Error
              ? error.message
              : 'Não foi possível iniciar a autenticação. Verifique a configuração e tente novamente.',
          );
        }
      } finally {
        if (isMounted) setIsAuthLoading(false);
      }
    }

    setIsAuthLoading(true);
    setAuthInitializationError(null);
    void restoreSession();

    return () => {
      isMounted = false;
      unsubscribe?.();
    };
  }, [authRetryToken]);

  useEffect(() => {
    let active = true;
    const userId = authSession?.user.id;

    function handleNetworkState(state: Network.NetworkState) {
      const connected = state.isConnected === true && state.isInternetReachable !== false;
      networkConnectedRef.current = connected;
      setIsNetworkConnected(connected);
      if (connected && userId) void refreshRemoteData(userId);
    }

    function refreshNetworkState() {
      void Network.getNetworkStateAsync()
        .then((state) => {
          if (active) handleNetworkState(state);
        })
        .catch((error: unknown) => {
          console.warn(
            'Não foi possível verificar a conexão de rede.',
            getSafeLoadErrorDiagnostic(error),
          );
        });
    }

    const subscription = Network.addNetworkStateListener(handleNetworkState);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshNetworkState();
    });
    refreshNetworkState();

    return () => {
      active = false;
      subscription.remove();
      appStateSubscription.remove();
    };
  }, [authSession?.user.id]);

  useEffect(() => {
    let isMounted = true;
    const userId = authSession?.user.id;

    if (!userId) {
      dataRef.current = null;
      dataUserIdRef.current = null;
      offlineStoreRef.current = null;
      setLocalData(null);
      setOfflineStore(null);
      setRemoteAnimals([]);
      setRemoteWeighings([]);
      setRemoteHandlingData({ handlings: [], participants: [] });
      setLoadError(false);
      setIsLoadingData(false);
      return () => {
        isMounted = false;
      };
    }

    setIsLoadingData(true);
    void (async () => {
      try {
        const [loadedData, loadedStore] = await Promise.all([
          loadLocalAppData(userId),
          loadOfflineSyncStore(userId),
        ]);
        if (!isMounted || activeUserIdRef.current !== userId) return;
        dataRef.current = loadedData;
        dataUserIdRef.current = userId;
        setLocalData(loadedData);
        displayOfflineStore(userId, loadedStore);

        const hasCachedData = loadedStore.hasRemoteSnapshot || loadedStore.operations.length > 0;
        setLoadError(!hasCachedData);
        if (hasCachedData) setIsLoadingData(false);
        await refreshRemoteData(userId);
      } catch (error: unknown) {
        console.warn(
          'Não foi possível carregar os dados locais da conta.',
          getSafeLoadErrorDiagnostic(error),
        );
        if (isMounted) setLoadError(true);
      } finally {
        if (isMounted) setIsLoadingData(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [authSession?.user.id]);

  useEffect(() => {
    const userId = authSession?.user.id;
    if (!userId || (screen !== 'animals' && screen !== 'alerts')) return;

    const cachedDataAvailable = Boolean(
      offlineStoreRef.current
      && (offlineStoreRef.current.hasRemoteSnapshot || offlineStoreRef.current.operations.length > 0),
    );
    setListLoadStatus(cachedDataAvailable ? 'ready' : 'loading');
    void refreshRemoteData(userId);
  }, [authSession?.user.id, screen, listRetryToken]);

  useEffect(() => {
    const userId = authSession?.user.id;
    const hasCachedHandlingData = Boolean(
      offlineStore?.hasRemoteSnapshot || (offlineStore?.operations.length ?? 0) > 0,
    );
    if (
      !userId
      || dataUserIdRef.current !== userId
      || !hasCachedHandlingData
      || notificationPermissionStatus !== 'granted'
    ) {
      return;
    }

    let active = true;
    void syncHandlingNotifications(userId, remoteHandlingData)
      .then(() => {
        if (active) setNotificationError(null);
      })
      .catch((error: unknown) => {
        console.error('Não foi possível sincronizar os lembretes de manejo.', error);
        if (active) setNotificationError('Não foi possível agendar os avisos. Tente novamente.');
      });

    return () => {
      active = false;
    };
  }, [
    authSession?.user.id,
    notificationPermissionStatus,
    offlineStore?.hasRemoteSnapshot,
    offlineStore?.operations.length,
    remoteHandlingData,
  ]);

  useEffect(() => {
    const pendingNotification = pendingNotificationRef.current;
    const userId = authSession?.user.id;
    if (!pendingNotification || !userId) return;
    if (pendingNotification.userId !== userId) {
      pendingNotificationRef.current = null;
      return;
    }
    if (loadError) {
      pendingNotificationRef.current = null;
      return;
    }

    const hasCachedHandlingData = Boolean(
      offlineStore?.hasRemoteSnapshot || (offlineStore?.operations.length ?? 0) > 0,
    );
    if (dataUserIdRef.current !== userId || !hasCachedHandlingData) return;

    const matchingAlert = buildHandlingAlerts(remoteHandlingData, remoteAnimals).find(
      (alert) => alert.handlingId === pendingNotification.handlingId,
    );
    pendingNotificationRef.current = null;
    if (!matchingAlert) return;

    setSelectedAlertId(matchingAlert.handlingId);
    setScreen('alerts');
  }, [
    authSession?.user.id,
    loadError,
    notificationResponseVersion,
    offlineStore,
    remoteAnimals,
    remoteHandlingData,
  ]);

  function retryLoadData() {
    const userId = authSession?.user.id;
    if (!userId) return;

    setIsLoadingData(true);
    setLoadError(false);
    Promise.all([loadLocalAppData(userId), loadOfflineSyncStore(userId)])
      .then(async ([loadedData, loadedStore]) => {
        if (activeUserIdRef.current !== userId) return;
        dataRef.current = loadedData;
        dataUserIdRef.current = userId;
        setLocalData(loadedData);
        displayOfflineStore(userId, loadedStore);
        await refreshRemoteData(userId);
      })
      .catch((error: unknown) => {
        if (activeUserIdRef.current !== userId) return;
        console.warn(
          'Não foi possível carregar os dados locais da conta.',
          getSafeLoadErrorDiagnostic(error),
        );
        setLoadError(true);
      })
      .finally(() => {
        if (activeUserIdRef.current === userId) setIsLoadingData(false);
      });
  }

  function retryCurrentList() {
    setListRetryToken((current) => current + 1);
  }

  function persistData(update: (current: LocalAppData) => LocalAppData): Promise<boolean> {
    const operation = writeQueueRef.current.then(async () => {
      const current = dataRef.current;
      const userId = authSession?.user.id;
      if (!current || !userId || activeUserIdRef.current !== userId || dataUserIdRef.current !== userId) return false;

      const next = update(current);
      await saveLocalAppData(userId, next);
      dataRef.current = next;
      setLocalData(next);
      return true;
    });

    const result = operation.catch((error: unknown) => {
      console.error('Não foi possível salvar os dados locais.', error);
      Alert.alert(
        'Não foi possível salvar',
        'A alteração não foi gravada no aparelho. Tente novamente.',
      );
      return false;
    });
    writeQueueRef.current = result.then(() => undefined);
    return result;
  }

  async function handleLogin(email: string, password: string): Promise<void> {
    const session = await signInWithEmail(email, password);
    await ensureUserProfile(session);
    updateAuthSession(session);
    setAuthInitializationError(null);
    setScreen('dashboard');
  }

  async function handleRegister(
    name: string,
    email: string,
    password: string,
  ): Promise<{ requiresEmailConfirmation: boolean }> {
    const { result, session } = await registerWithEmail(name, email, password);
    if (session) {
      let profileSaved = true;
      try {
        await ensureUserProfile(session);
      } catch (error: unknown) {
        profileSaved = false;
        console.error('A conta foi criada, mas não foi possível salvar o perfil.', error);
      }

      updateAuthSession(session);
      setAuthInitializationError(null);
      setScreen('dashboard');
      if (!profileSaved) {
        Alert.alert(
          'Conta criada com sucesso',
          'Você já pode usar o aplicativo, mas não foi possível salvar seu perfil no servidor. Tente entrar novamente mais tarde.',
        );
      } else {
        Alert.alert('Conta criada com sucesso', 'Cadastro concluído e acesso liberado.');
      }
    }
    return result;
  }

  async function handleEnableNotifications(): Promise<void> {
    setNotificationError(null);
    try {
      const currentStatus = await getHandlingNotificationPermissionStatus();
      setNotificationPermissionStatus(currentStatus);
      if (currentStatus === 'denied') {
        await Linking.openSettings();
        return;
      }

      const status = currentStatus === 'granted'
        ? currentStatus
        : await requestHandlingNotificationPermission();
      setNotificationPermissionStatus(status);
      if (status !== 'granted') return;

      const userId = authSession?.user.id;
      const currentStore = offlineStoreRef.current;
      if (
        userId
        && dataUserIdRef.current === userId
        && currentStore
        && (currentStore.hasRemoteSnapshot || currentStore.operations.length > 0)
      ) {
        await syncHandlingNotifications(userId, currentStore.handlingData);
      }
    } catch (error: unknown) {
      console.error('Não foi possível ativar as notificações de manejo.', error);
      setNotificationError('Não foi possível ativar as notificações. Tente novamente.');
      Alert.alert(
        'Não foi possível ativar',
        'Confira as permissões de notificação do aparelho e tente novamente.',
      );
    }
  }

  async function handleSignOut(): Promise<void> {
    const userId = authSession?.user.id;
    if (userId) {
      try {
        await clearHandlingNotifications(userId);
      } catch (error: unknown) {
        console.error('Não foi possível remover os lembretes desta conta.', error);
        Alert.alert(
          'Não foi possível limpar os lembretes',
          'Tente novamente antes de sair da conta.',
        );
        return;
      }
    }

    try {
      await signOut();
    } catch (error: unknown) {
      console.error('Não foi possível encerrar a sessão.', error);
      Alert.alert('Não foi possível sair', 'Verifique sua conexão e tente novamente.');
    }
  }

  if (!fontsLoaded || isAuthLoading || (authSession !== null && isLoadingData)) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (authInitializationError) {
    return (
      <View style={styles.loadingScreen}>
        <Text style={styles.loadErrorTitle}>{authInitializationError}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setAuthRetryToken((current) => current + 1)}
          style={styles.retryButton}
        >
          <Text style={styles.retryButtonText}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  if (!authSession || screen === 'auth') {
    return (
      <>
        <StatusBar style="dark" />
        <AuthScreen onLogin={handleLogin} onRegister={handleRegister} />
      </>
    );
  }

  if (loadError || !localData) {
    return (
      <View style={styles.loadingScreen}>
        <Text style={styles.loadErrorTitle}>Não foi possível carregar seus dados.</Text>
        <Pressable accessibilityRole="button" onPress={retryLoadData} style={styles.retryButton}>
          <Text style={styles.retryButtonText}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  const remoteProfiles: Record<string, AnimalProfile> = {};
  const weighingsByAnimal: Record<string, WeighingRecord[]> = {};
  for (const weighing of remoteWeighings) {
    (weighingsByAnimal[weighing.animal_id] ??= []).push(weighing);
  }
  for (const animal of remoteAnimals) {
    const handlingSummary = buildAnimalHandlingSummary(animal.id, remoteHandlingData);
    remoteProfiles[animal.id] = animalRecordToProfile(
      animal,
      localData.profiles[animal.id],
      weighingsByAnimal[animal.id] ?? [],
      handlingSummary.history,
      handlingSummary.nextHandling,
      handlingSummary.hasRemoteRecords,
    );
  }
  const appData: LocalAppData = {
    ...localData,
    animals: remoteAnimals.map(animalRecordToListAnimal),
    alerts: buildHandlingAlerts(remoteHandlingData, remoteAnimals),
    profiles: { ...localData.profiles, ...remoteProfiles },
  };
  const syncStatus: 'synced' | 'offline' | 'pending' =
    (offlineStore?.operations.length ?? 0) > 0
      ? 'pending'
      : isNetworkConnected === false ? 'offline' : 'synced';
  const handlingAlertsAvailable = Boolean(
    offlineStore?.hasRemoteSnapshot || (offlineStore?.operations.length ?? 0) > 0,
  );
  const selectedAnimal = selectedAnimalId ? appData.profiles[selectedAnimalId] : undefined;
  const animalsWithPendingHandlings = new Set(
    remoteHandlingData.participants
      .filter((participant) => participant.status === 'pending')
      .map((participant) => participant.animal_id),
  );
  const handlingAnimals: HandlingAnimal[] = appData.animals.map((animal) => ({
    id: animal.id,
    tagNumber: animal.brinco,
    name: animal.nome,
    category: animal.categoria === 'Vacas'
      ? 'Vaca'
      : animal.categoria === 'Novilhas'
        ? 'Novilha'
        : animal.categoria === 'Bezerros'
          ? animal.gender === 'Fêmea' ? 'Bezerra' : 'Bezerro'
          : animal.categoria === 'Garrotes'
            ? 'Garrote'
            : 'Touro',
    breed: animal.raca,
    hasPendingAlert: animalsWithPendingHandlings.has(animal.id),
  }));

  async function handleSaveAnimal(data: AnimalInput): Promise<boolean> {
    const userId = authSession?.user.id;
    if (!userId) return false;

    const isEditing = editingAnimal !== undefined;
    if (isEditing && !selectedAnimalId) return false;
    const animalId = isEditing ? selectedAnimalId : null;
    const currentAnimal = animalId
      ? remoteAnimals.find((animal) => animal.id === animalId)
      : undefined;
    if (animalId && !currentAnimal) {
      Alert.alert('Animal indisponível', 'Atualize os dados do rebanho antes de editar este animal.');
      return false;
    }
    const expectedVersion = currentAnimal?.version ?? null;
    const savedAnimalId = animalId ?? Crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const { photoUri: _photoUri, ...offlineInput } = data;
    const offlineOperation: OfflineOperation = {
      id: Crypto.randomUUID(),
      kind: 'animal.save',
      animalId: savedAnimalId,
      expectedVersion,
      input: offlineInput,
      createdAt,
    };
    const queueFirst = isNetworkCurrentlyOffline()
      || (offlineStoreRef.current?.operations.length ?? 0) > 0;
    let savedAnimal: AnimalRecord;

    try {
      if (queueFirst) {
        if (!await enqueueOfflineOperation(userId, offlineOperation)) return false;
        savedAnimal = createAnimalRecordDraft(
          userId,
          savedAnimalId,
          data,
          expectedVersion === null ? 1 : expectedVersion + 1,
        );
      } else {
        try {
          savedAnimal = await saveRemoteAnimal(
            userId,
            animalId,
            data,
            expectedVersion,
            savedAnimalId,
          );
        } catch (error: unknown) {
          if (error instanceof ConcurrencyConflictError) {
            showDirectConcurrencyConflict(() => {
              void refreshRemoteData(userId).then((refreshed) => {
                if (!refreshed || activeUserIdRef.current !== userId) return;
                setEditingAnimal(undefined);
                const animalStillExists = offlineStoreRef.current?.animals.some(
                  (animal) => animal.id === savedAnimalId,
                );
                if (animalStillExists) {
                  setScreen('animal-profile');
                } else {
                  setSelectedAnimalId(null);
                  setScreen('animals');
                }
              });
            }, () => {
              setEditingAnimal(undefined);
              setSelectedAnimalId(null);
              setScreen('animals');
            });
            return false;
          }
          if (!isNetworkUnavailable(error) && !isNetworkCurrentlyOffline()) throw error;
          if (!await enqueueOfflineOperation(userId, offlineOperation)) return false;
          savedAnimal = createAnimalRecordDraft(
            userId,
            savedAnimalId,
            data,
            expectedVersion === null ? 1 : expectedVersion + 1,
          );
        }
      }
      if (activeUserIdRef.current !== userId) return false;

      if (!queueFirst && offlineStoreRef.current?.operations.length === 0) {
        const persisted = await updateOfflineStore(userId, (current) => ({
          ...current,
          animals: [
            ...current.animals.filter((animal) => animal.id !== savedAnimal.id),
            savedAnimal,
          ].sort((first, second) => first.tag_number.localeCompare(second.tag_number)),
        }));
        if (!persisted) return false;
      }

      const profile = {
        ...animalRecordToProfile(savedAnimal, dataRef.current?.profiles[savedAnimal.id]),
        photoUri: data.photoUri ?? null,
      };
      await persistData((current) => ({
        ...current,
        profiles: { ...current.profiles, [savedAnimal.id]: profile },
      }));
      if (activeUserIdRef.current !== userId) return false;

      setSelectedAnimalId(savedAnimal.id);
      setEditingAnimal(undefined);
      setScreen(isEditing ? 'animal-profile' : 'animals');
      return true;
    } catch (error: unknown) {
      console.error('Não foi possível salvar o animal no Supabase.', error);
      Alert.alert('Não foi possível salvar o animal', getAnimalErrorMessage(error));
      return false;
    }
  }

  function handleOpenAnimal(animal: Animal) {
    setSelectedAnimalId(animal.id);
    setScreen('animal-profile');
  }

  function handleEditAnimal(tagNumber: string) {
    if (!selectedAnimal || tagNumber !== selectedAnimal.tagNumber) return;

    setSelectedAnimalId(appData.animals.find((animal) => animal.brinco === tagNumber)?.id ?? null);
    setEditingAnimal({
      tagNumber: selectedAnimal.tagNumber,
      name: selectedAnimal.name,
      photoUri: selectedAnimal.photoUri,
      category: selectedAnimal.category === 'Vaca'
        || selectedAnimal.category === 'Novilha'
        || selectedAnimal.category === 'Bezerra'
        || selectedAnimal.category === 'Bezerro'
        || selectedAnimal.category === 'Garrote'
        || selectedAnimal.category === 'Touro'
        ? selectedAnimal.category
        : 'Novilha',
      gender: selectedAnimal.gender === 'Macho' ? 'Macho' : 'Fêmea',
      breed: selectedAnimal.breed,
      ageMonths: selectedAnimal.ageMonths ?? estimateAgeInMonths(selectedAnimal.birthDate),
      birthDate: selectedAnimal.birthDate,
      origin: selectedAnimal.origin === 'Comprado' || selectedAnimal.origin === 'Externo' ? selectedAnimal.origin : 'Nascido no Local',
      status: selectedAnimal.status === 'Ativa' ? 'Ativo' : 'Inativo',
      notes: selectedAnimal.notes,
    });
    setScreen('animal-registration');
  }

  async function handleDeleteAnimal(tagNumber: string): Promise<boolean> {
    const userId = authSession?.user.id;
    const animal = remoteAnimals.find((item) => item.tag_number === tagNumber);
    if (!userId || !animal) return false;
    const animalId = animal.id;

    try {
      const deletedAt = new Date().toISOString();
      const operation: OfflineOperation = {
        id: Crypto.randomUUID(),
        kind: 'animal.delete',
        animalId,
        expectedVersion: animal.version,
        deletedAt,
        createdAt: deletedAt,
      };
      const queueFirst = isNetworkCurrentlyOffline()
        || (offlineStoreRef.current?.operations.length ?? 0) > 0;
      if (queueFirst) {
        if (!await enqueueOfflineOperation(userId, operation)) return false;
      } else {
        try {
          await softDeleteAnimal(userId, animalId, animal.version, deletedAt);
        } catch (error: unknown) {
          if (error instanceof ConcurrencyConflictError) {
            showDirectConcurrencyConflict(() => {
              void refreshRemoteData(userId).then((refreshed) => {
                if (refreshed && activeUserIdRef.current === userId) setScreen('animals');
              });
            });
            return false;
          }
          if (!isNetworkUnavailable(error) && !isNetworkCurrentlyOffline()) throw error;
          if (!await enqueueOfflineOperation(userId, operation)) return false;
        }
      }
      if (activeUserIdRef.current !== userId) return false;

      if (!queueFirst && offlineStoreRef.current?.operations.length === 0) {
        const persisted = await updateOfflineStore(userId, (current) => ({
          ...current,
          animals: current.animals.filter((animal) => animal.id !== animalId),
        }));
        if (!persisted) return false;
      }
      await persistData((current) => {
        const { [animalId]: _deletedProfile, ...profiles } = current.profiles;
        return { ...current, profiles };
      });
      if (activeUserIdRef.current !== userId) return false;
      setSelectedAnimalId(null);
      setEditingAnimal(undefined);
      setScreen('animals');
      return true;
    } catch (error: unknown) {
      console.error('Não foi possível excluir o animal no Supabase.', error);
      Alert.alert('Não foi possível excluir o animal', getAnimalErrorMessage(error));
      return false;
    }
  }

  function handleCancelAnimalForm() {
    setScreen(editingAnimal ? 'animal-profile' : 'animals');
  }

  async function handleSaveWeight(weight: number, date: string): Promise<boolean> {
    const userId = authSession?.user.id;
    if (!userId || !selectedAnimalId) return false;

    try {
      const weighingId = Crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const operation: OfflineOperation = {
        id: Crypto.randomUUID(),
        kind: 'weighing.create',
        weighingId,
        animalId: selectedAnimalId,
        weight,
        date,
        createdAt,
      };
      const queueFirst = isNetworkCurrentlyOffline()
        || (offlineStoreRef.current?.operations.length ?? 0) > 0;
      let weighing: WeighingRecord;
      if (queueFirst) {
        if (!await enqueueOfflineOperation(userId, operation)) return false;
        weighing = createWeighingRecordDraft(
          userId,
          selectedAnimalId,
          weight,
          date,
          weighingId,
          createdAt,
        );
      } else {
        try {
          weighing = await saveWeighing(userId, selectedAnimalId, weight, date, weighingId);
        } catch (error: unknown) {
          if (!isNetworkUnavailable(error) && !isNetworkCurrentlyOffline()) throw error;
          if (!await enqueueOfflineOperation(userId, operation)) return false;
          weighing = createWeighingRecordDraft(
            userId,
            selectedAnimalId,
            weight,
            date,
            weighingId,
            createdAt,
          );
        }
      }
      if (activeUserIdRef.current !== userId) return false;
      if (!queueFirst && offlineStoreRef.current?.operations.length === 0) {
        const persisted = await updateOfflineStore(userId, (current) => ({
          ...current,
          weighings: [
            weighing,
            ...current.weighings.filter((item) => item.id !== weighing.id),
          ].sort((first, second) =>
            second.weighed_on.localeCompare(first.weighed_on)
            || second.created_at.localeCompare(first.created_at)
            || second.id.localeCompare(first.id),
          ),
        }));
        if (!persisted) return false;
      }
      return true;
    } catch (error: unknown) {
      console.error('Não foi possível salvar a pesagem no Supabase.', error);
      Alert.alert('Não foi possível salvar a pesagem', getWeighingErrorMessage(error));
      return false;
    }
  }

  function handleNavigateToHandling(tagNumber: string) {
    if (tagNumber === selectedAnimal?.tagNumber) setScreen('handling-registration');
  }

  async function handleConfirmHandlingSave(formData: HandlingFormData): Promise<boolean> {
    const userId = authSession?.user.id;
    if (!userId) return false;

    try {
      const handlingId = Crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const operation: OfflineOperation = {
        id: Crypto.randomUUID(),
        kind: 'handling.create',
        handlingId,
        formData,
        createdAt,
      };
      const queueFirst = isNetworkCurrentlyOffline()
        || (offlineStoreRef.current?.operations.length ?? 0) > 0;
      if (queueFirst) {
        if (!await enqueueOfflineOperation(userId, operation)) return false;
      } else {
        try {
          await createHandling(formData, userId, handlingId);
        } catch (error: unknown) {
          if (!isNetworkUnavailable(error) && !isNetworkCurrentlyOffline()) throw error;
          if (!await enqueueOfflineOperation(userId, operation)) return false;
        }
      }
      if (activeUserIdRef.current !== userId) return false;

      if (!queueFirst && offlineStoreRef.current?.operations.length === 0) {
        const draft = createHandlingDraft(userId, handlingId, formData);
        const persisted = await updateOfflineStore(userId, (current) => ({
          ...current,
          handlingData: {
            handlings: [draft.handling, ...current.handlingData.handlings],
            participants: [...draft.participants, ...current.handlingData.participants],
          },
        }));
        if (!persisted) return false;
      }
      return true;
    } catch (error: unknown) {
      console.error('Não foi possível salvar o manejo no Supabase.', error);
      Alert.alert('Não foi possível salvar o manejo', getHandlingErrorMessage(error));
      return false;
    }
  }

  async function handleResolveAlert(alertId: string): Promise<boolean> {
    const userId = authSession?.user.id;
    const alert = appData.alerts.find((item) => item.id === alertId);
    if (!userId || !alert) return false;
    const handling = remoteHandlingData.handlings.find(
      (item) => item.id === alert.handlingId,
    );
    if (!handling) return false;

    const performedDate = getTodayIsoDate();
    try {
      const operation: OfflineOperation = {
        id: Crypto.randomUUID(),
        kind: 'handling.complete',
        handlingId: alert.handlingId,
        expectedVersion: handling.version,
        performedDate,
        createdAt: new Date().toISOString(),
      };
      const queueFirst = isNetworkCurrentlyOffline()
        || (offlineStoreRef.current?.operations.length ?? 0) > 0;
      if (queueFirst) {
        if (!await enqueueOfflineOperation(userId, operation)) return false;
      } else {
        try {
          await completeHandling(alert.handlingId, performedDate, handling.version);
        } catch (error: unknown) {
          if (error instanceof ConcurrencyConflictError) {
            showDirectConcurrencyConflict(() => {
              void refreshRemoteData(userId);
            });
            return false;
          }
          if (!isNetworkUnavailable(error) && !isNetworkCurrentlyOffline()) throw error;
          if (!await enqueueOfflineOperation(userId, operation)) return false;
        }
      }
      if (activeUserIdRef.current !== userId) return false;

      if (!queueFirst && offlineStoreRef.current?.operations.length === 0) {
        const persisted = await updateOfflineStore(userId, (current) => ({
          ...current,
          handlingData: {
            handlings: current.handlingData.handlings.map((handling) =>
              handling.id === alert.handlingId
                ? {
                  ...handling,
                  status: 'completed',
                  performed_date: performedDate,
                  version: handling.version + 1,
                }
                : handling,
            ),
            participants: current.handlingData.participants.map((participant) =>
              participant.handling_id === alert.handlingId && participant.status === 'pending'
                ? { ...participant, status: 'completed', performed_date: performedDate }
                : participant,
            ),
          },
        }));
        if (!persisted) return false;
      }
      return true;
    } catch (error: unknown) {
      console.error('Não foi possível concluir o manejo no Supabase.', error);
      Alert.alert('Não foi possível concluir o manejo', getHandlingErrorMessage(error));
      return false;
    }
  }

  return (
    <>
      <StatusBar style="dark" />
      {screen === 'dashboard' && (
        <DashboardScreen
          animals={appData.animals}
          alerts={appData.alerts}
          handlingAlertsAvailable={handlingAlertsAvailable}
          syncStatus={syncStatus}
          syncError={syncError}
          syncErrorDiagnostic={syncErrorDiagnostic}
          syncConflict={syncConflict !== null}
          onRetrySync={() => {
            const userId = authSession?.user.id;
            if (!userId) return;
            if (syncConflictRef.current) {
              void resolveOfflineConflict(userId);
            } else {
              void refreshRemoteData(userId);
            }
          }}
          onNavigateToDashboard={() => setScreen('dashboard')}
          onNavigateToAnimals={() => setScreen('animals')}
          onNavigateToAlerts={() => setScreen('alerts')}
          onNavigateToConsultation={() => setScreen('smart-consultation')}
          onOpenStateCatalog={() => setScreen('system-state-catalog')}
          onSignOut={handleSignOut}
        />
      )}
      {screen === 'animals' && (
        <AnimalListScreen
          animals={appData.animals}
          alertCount={appData.alerts.length}
          loadStatus={listLoadStatus}
          onRetryLoad={retryCurrentList}
          onNavigateToAlerts={() => setScreen('alerts')}
          onNavigateToConsultation={() => setScreen('smart-consultation')}
          onNavigateToDashboard={() => setScreen('dashboard')}
          onNavigateToAnimal={handleOpenAnimal}
          onNavigateToCreateAnimal={() => {
            setEditingAnimal(undefined);
            setScreen('animal-registration');
          }}
        />
      )}
      {screen === 'animal-registration' && (
        <AnimalRegistrationScreen
          initialAnimal={editingAnimal}
          onCancel={handleCancelAnimalForm}
          onSaveAnimal={handleSaveAnimal}
        />
      )}
      {screen === 'animal-profile' && selectedAnimal && (
        <AnimalProfileScreen
          animal={selectedAnimal}
          syncStatus={syncStatus}
          onBack={() => setScreen('animals')}
          onDeleteConfirm={handleDeleteAnimal}
          onEdit={handleEditAnimal}
          onNavigateToHandling={handleNavigateToHandling}
          onSaveWeight={handleSaveWeight}
        />
      )}
      {screen === 'handling-registration' && (
        <HandlingRegistrationScreen
          animals={handlingAnimals}
          initialAnimalId={handlingAnimals.find((animal) => animal.tagNumber === selectedAnimal?.tagNumber)?.id || ''}
          syncStatus={syncStatus}
          onCancel={() => setScreen('animal-profile')}
          onConfirmHandlingSave={handleConfirmHandlingSave}
          onReturnToDashboard={() => setScreen('dashboard')}
          onViewHandlingDetails={() => setScreen('dashboard')}
        />
      )}
      {screen === 'smart-consultation' && (
        <SmartConsultationScreen
          alertCount={appData.alerts.length}
          onAskQuestion={askSmartConsultation}
          onTabChange={(tabIndex) => {
            if (tabIndex === 0) setScreen('dashboard');
            if (tabIndex === 2) setScreen('alerts');
            if (tabIndex === 1) setScreen('animals');
            if (tabIndex === 3) setScreen('smart-consultation');
          }}
        />
      )}
      {screen === 'alerts' && (
        <AlertsScreen
          alerts={appData.alerts}
          handlingAlertsAvailable={handlingAlertsAvailable}
          notificationPermissionStatus={notificationPermissionStatus}
          notificationError={notificationError}
          syncStatus={syncStatus}
          loadStatus={listLoadStatus}
          onRetryLoad={retryCurrentList}
          onEnableNotifications={handleEnableNotifications}
          onClearSelectedAlert={() => setSelectedAlertId(null)}
          onResolveAlert={handleResolveAlert}
          onSelectAlert={(handlingId) => setSelectedAlertId(handlingId)}
          onTabChange={(tabIndex) => {
            if (tabIndex === 0) setScreen('dashboard');
            if (tabIndex === 1) setScreen('animals');
            if (tabIndex === 2) setScreen('alerts');
            if (tabIndex === 3) setScreen('smart-consultation');
          }}
          selectedAlertId={selectedAlertId}
        />
      )}
      {screen === 'system-state-catalog' && (
        <SystemStateCatalogScreen
          initialState="loading"
          onCancelAction={() => setScreen('dashboard')}
          onContinueOffline={() => setScreen('dashboard')}
          onRefreshConflictData={() => console.log('Dados atualizados para revisão.')}
        />
      )}
    </>
  );
}

function formatWeight(weight: number) {
  return Number.isInteger(weight) ? String(weight) : weight.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

function categoryToListCategory(category: AnimalInput['category']): Animal['categoria'] {
  if (category === 'Vaca') return 'Vacas';
  if (category === 'Novilha') return 'Novilhas';
  if (category === 'Garrote') return 'Garrotes';
  if (category === 'Bezerra' || category === 'Bezerro') return 'Bezerros';
  return 'Touros';
}

function animalRecordToListAnimal(animal: AnimalRecord): Animal {
  const category = databaseCategoryToFormCategory(animal.category);
  const birthDate = animal.birth_date ? formatDatabaseDate(animal.birth_date) : '';
  return {
    id: animal.id,
    brinco: animal.tag_number,
    nome: animal.name ?? undefined,
    categoria: categoryToListCategory(category),
    raca: animal.breed,
    status: 'Sem histórico',
    gender: animal.sex === 'female' ? 'Fêmea' : 'Macho',
    ageMonths: animal.age_months ?? (birthDate ? estimateAgeInMonths(birthDate) : 0),
  };
}

function buildAnimalHandlingSummary(
  animalId: string,
  remoteData: RemoteHandlingData,
): {
  history: HistoryItem[];
  nextHandling?: AnimalProfile['nextHandling'];
  hasRemoteRecords: boolean;
} {
  const handlingsById = new Map(remoteData.handlings.map((handling) => [handling.id, handling]));
  const history: HistoryItem[] = [];
  const pendingHandlings: HandlingRecord[] = [];
  let hasRemoteRecords = false;

  for (const participant of remoteData.participants) {
    if (participant.animal_id !== animalId) continue;
    const handling = handlingsById.get(participant.handling_id);
    if (!handling) continue;

    hasRemoteRecords = true;
    const isPending = participant.status === 'pending';
    const performedDate = participant.performed_date
      ?? handling.performed_date
      ?? handling.scheduled_date;
    history.push({
      id: `${handling.id}:${animalId}`,
      type: handlingTypeToHistoryType(handling.type),
      title: handlingTypeToLabel(handling.type),
      date: formatDatabaseDate(isPending ? handling.scheduled_date : performedDate),
      ...(handling.notes ? { details: handling.notes } : {}),
      status: isPending ? 'Agendado' : 'Realizado',
    });

    if (isPending) pendingHandlings.push(handling);
  }

  pendingHandlings.sort((first, second) =>
    first.scheduled_date.localeCompare(second.scheduled_date),
  );
  const nextHandlingRecord = pendingHandlings[0];
  const nextHandling = nextHandlingRecord
    ? {
        title: handlingTypeToLabel(nextHandlingRecord.type),
        date: formatDatabaseDate(nextHandlingRecord.scheduled_date),
        daysNotice: formatDaysNotice(formatDatabaseDate(nextHandlingRecord.scheduled_date)),
      }
    : undefined;

  return { history, nextHandling, hasRemoteRecords };
}

function buildHandlingAlerts(
  remoteData: RemoteHandlingData,
  animals: AnimalRecord[],
): AlertItem[] {
  const animalsById = new Map(animals.map((animal) => [animal.id, animal]));
  const pendingByHandling = new Map<string, HandlingParticipantRecord[]>();
  for (const participant of remoteData.participants) {
    if (participant.status !== 'pending') continue;
    const participants = pendingByHandling.get(participant.handling_id) ?? [];
    participants.push(participant);
    pendingByHandling.set(participant.handling_id, participants);
  }

  const alerts: AlertItem[] = [];
  for (const handling of remoteData.handlings) {
    const pendingParticipants = pendingByHandling.get(handling.id) ?? [];
    if (pendingParticipants.length === 0) continue;

    const daysUntil = daysUntilDate(handling.scheduled_date);
    if (!Number.isFinite(daysUntil) || daysUntil > 7) continue;

    const firstParticipant = pendingParticipants[0];
    const targetAnimal = firstParticipant
      ? animalsById.get(firstParticipant.animal_id)
      : undefined;
    const targetSummary = handling.scope === 'individual'
      ? formatAnimalSummary(targetAnimal)
      : formatCollectiveSummary(pendingParticipants, animalsById);

    alerts.push({
      id: handling.id,
      handlingId: handling.id,
      handlingType: handlingTypeToLabel(handling.type),
      scope: handling.scope === 'collective' ? 'coletivo' : 'individual',
      targetSummary,
      ...(handling.scope === 'individual' && targetAnimal
        ? { targetTagNumber: targetAnimal.tag_number }
        : {}),
      dueDate: handling.scheduled_date,
      daysNoticeText: formatAlertDaysNotice(daysUntil),
      severity: daysUntil < 0 ? 'delayed' : 'upcoming',
    });
  }

  return alerts.sort((first, second) => first.dueDate.localeCompare(second.dueDate));
}

function formatAnimalSummary(animal?: AnimalRecord): string {
  if (!animal) return 'Animal não encontrado';
  const name = animal.name ? ` - ${animal.name}` : '';
  const category = databaseCategoryToFormCategory(animal.category);
  return `Animal ${animal.tag_number}${name} (${category} • ${animal.breed})`;
}

function formatCollectiveSummary(
  participants: HandlingParticipantRecord[],
  animalsById: Map<string, AnimalRecord>,
): string {
  const sampleParticipants = participants.slice(0, 3);
  const tags = sampleParticipants.map((participant) =>
    animalsById.get(participant.animal_id)?.tag_number ?? 'animal não listado',
  );
  const remainder = participants.length - sampleParticipants.length;
  const sample = tags.length > 0 ? `: ${tags.join(', ')}` : '';
  const more = remainder > 0 ? ` e mais ${remainder}` : '';
  return `${participants.length} animal${participants.length === 1 ? '' : 'is'} pendente${participants.length === 1 ? '' : 's'}${sample}${more}`;
}

function handlingTypeToLabel(type: HandlingRecord['type']): HandlingType {
  const labels: Record<HandlingRecord['type'], HandlingType> = {
    vaccination: 'Vacinação',
    deworming: 'Vermifugação',
    insemination: 'Inseminação',
    birth: 'Parto',
    drying: 'Secagem',
  };
  return labels[type];
}

function handlingTypeToHistoryType(type: HandlingRecord['type']): HistoryItem['type'] {
  const historyTypes: Record<HandlingRecord['type'], HistoryItem['type']> = {
    vaccination: 'vaccine',
    deworming: 'deworming',
    insemination: 'breeding',
    birth: 'birth',
    drying: 'drying',
  };
  return historyTypes[type];
}

function daysUntilDate(value: string): number {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return Number.NaN;

  const dueDate = Date.UTC(year, month - 1, day);
  const today = new Date();
  const todayDate = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((dueDate - todayDate) / 86_400_000);
}

function formatAlertDaysNotice(days: number): string {
  if (days === 0) return 'Previsto para hoje';
  if (days === 1) return 'Previsto para amanhã';
  if (days === -1) return 'Atrasado há 1 dia';
  return days > 0 ? `Previsto em ${days} dias` : `Atrasado há ${Math.abs(days)} dias`;
}

function getTodayIsoDate(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function animalRecordToProfile(
  animal: AnimalRecord,
  previous?: AnimalProfile,
  weighings: WeighingRecord[] = [],
  handlingHistory: HistoryItem[] = [],
  remoteNextHandling?: AnimalProfile['nextHandling'],
  hasRemoteHandlingRecords = false,
): AnimalProfile {
  const birthDate = animal.birth_date ? formatDatabaseDate(animal.birth_date) : '';
  const historyById = new Map(
    (previous?.history ?? []).map((item) => [item.id, item]),
  );
  for (const weighing of weighings) {
    const item = weighingRecordToHistoryItem(weighing);
    historyById.set(item.id, item);
  }
  for (const item of handlingHistory) historyById.set(item.id, item);

  const history = [...historyById.values()].sort(
    (first, second) => dateValue(second.date) - dateValue(first.date),
  );
  const latestRemoteWeighing = weighings[0];
  const remoteWeightDate = latestRemoteWeighing
    ? formatDatabaseDate(latestRemoteWeighing.weighed_on)
    : null;
  const parsedPreviousWeightTime = previous?.lastWeightDate && previous.lastWeightDate !== '—'
    ? dateValue(previous.lastWeightDate)
    : Number.NEGATIVE_INFINITY;
  const previousWeightTime = Number.isFinite(parsedPreviousWeightTime)
    ? parsedPreviousWeightTime
    : Number.NEGATIVE_INFINITY;
  const remoteWeightTime = remoteWeightDate ? dateValue(remoteWeightDate) : Number.NEGATIVE_INFINITY;
  const remoteWeightIsLatest = latestRemoteWeighing !== undefined
    && remoteWeightTime >= previousWeightTime;

  return {
    tagNumber: animal.tag_number,
    name: animal.name ?? undefined,
    photoUri: previous?.photoUri ?? null,
    category: databaseCategoryToFormCategory(animal.category),
    breed: animal.breed,
    gender: animal.sex === 'female' ? 'Fêmea' : 'Macho',
    birthDate,
    ageMonths: animal.age_months ?? (birthDate ? estimateAgeInMonths(birthDate) : 0),
    origin: animal.origin === 'born_here'
      ? 'Nascido no Local'
      : animal.origin === 'purchased' ? 'Comprado' : 'Externo',
    status: animal.status === 'active' ? 'Ativa' : 'Inativa',
    currentWeight: remoteWeightIsLatest
      ? latestRemoteWeighing.weight_kg
      : previous?.currentWeight ?? 0,
    lastWeightDate: remoteWeightIsLatest
      ? remoteWeightDate ?? '—'
      : previous?.lastWeightDate ?? '—',
    ...(remoteNextHandling
      ? { nextHandling: remoteNextHandling }
      : !hasRemoteHandlingRecords && previous?.nextHandling
        ? { nextHandling: previous.nextHandling }
        : {}),
    history,
    notes: animal.notes ?? undefined,
  };
}

function weighingRecordToHistoryItem(weighing: WeighingRecord): AnimalProfile['history'][number] {
  return {
    id: weighing.id,
    type: 'weight',
    title: 'Pesagem',
    date: formatDatabaseDate(weighing.weighed_on),
    details: `${formatWeight(weighing.weight_kg)} kg`,
    status: 'Concluído',
  };
}

function databaseCategoryToFormCategory(category: AnimalRecord['category']): AnimalInput['category'] {
  const categories: Record<AnimalRecord['category'], AnimalInput['category']> = {
    cow: 'Vaca',
    heifer: 'Novilha',
    female_calf: 'Bezerra',
    male_calf: 'Bezerro',
    steer: 'Garrote',
    bull: 'Touro',
  };
  return categories[category];
}

function formatDatabaseDate(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function getAnimalErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
    return 'Já existe um animal com esse número de brinco na sua conta.';
  }

  if (error instanceof Error && /network|fetch|timeout/i.test(error.message)) {
    return 'Verifique sua conexão com a internet e tente novamente.';
  }

  return 'Verifique os dados informados e sua conexão com o Supabase, depois tente novamente.';
}

function getWeighingErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23503') {
    return 'O animal não foi encontrado para associar a pesagem.';
  }

  if (error instanceof Error && /network|fetch|timeout/i.test(error.message)) {
    return 'Verifique sua conexão com a internet e tente novamente.';
  }

  return 'Confira o peso e a data informados e tente novamente.';
}

function getHandlingErrorMessage(error: unknown): string {
  if (
    typeof error === 'object'
    && error !== null
    && 'code' in error
    && (error.code === 'PGRST202' || error.code === '42883')
  ) {
    return 'A função de manejos ainda não está disponível no Supabase. Execute a migration 20261128170000_handling_rpc.sql no SQL Editor e tente novamente.';
  }

  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23503') {
    return 'Um dos animais selecionados não está mais disponível na sua conta. Atualize a lista e tente novamente.';
  }

  if (error instanceof Error && /network|fetch|timeout/i.test(error.message)) {
    return 'Verifique sua conexão com a internet e tente novamente.';
  }

  return 'Confira os dados do manejo e verifique se as migrations do Supabase foram executadas.';
}

function estimateAgeInMonths(birthDate: string) {
  const [day, month, year] = birthDate.split('/').map(Number);
  if (!day || !month || !year) return 0;
  const today = new Date();
  const ageInMonths = (today.getFullYear() - year) * 12 + today.getMonth() - month + 1;
  return Math.max(0, ageInMonths - (today.getDate() < day ? 1 : 0));
}

function formatIsoDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function dateValue(value: string) {
  const [day, month, year] = value.split('/').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function formatDaysNotice(value: string) {
  const [day, month, year] = value.split('/').map(Number);
  const handlingDate = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((handlingDate.getTime() - today.getTime()) / 86_400_000);

  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  if (days === -1) return 'Há 1 dia';
  return days > 0 ? `Em ${days} dias` : `Há ${Math.abs(days)} dias`;
}

const styles = StyleSheet.create({
  loadingScreen: {
    alignItems: 'center',
    backgroundColor: colors.page,
    flex: 1,
    justifyContent: 'center',
  },
  loadErrorTitle: {
    color: colors.text,
    fontSize: 17,
    marginBottom: 16,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  retryButtonText: {
    color: colors.white,
    fontWeight: '600',
  },
});
