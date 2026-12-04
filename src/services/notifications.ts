import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
// Avoid loading Expo Go's unsupported remote push-token registration for local reminders.
import cancelScheduledNotificationAsync from 'expo-notifications/build/cancelScheduledNotificationAsync';
import dismissNotificationAsync from 'expo-notifications/build/dismissNotificationAsync';
import { getPermissionsAsync, requestPermissionsAsync } from 'expo-notifications/build/NotificationPermissions';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { SchedulableTriggerInputTypes } from 'expo-notifications/build/Notifications.types';
import scheduleNotificationAsync from 'expo-notifications/build/scheduleNotificationAsync';
import setNotificationChannelAsync from 'expo-notifications/build/setNotificationChannelAsync';

import type { RemoteHandlingData } from './handlings';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined';
type HandlingReminderType = RemoteHandlingData['handlings'][number]['type'];

interface ReminderEntry {
  dueDate: string;
  notificationId: string;
  delivery: 'scheduled' | 'immediate';
}

interface ReminderStore {
  version: 1;
  reminders: Record<string, ReminderEntry>;
}

const STORAGE_KEY_PREFIX = 'rebanho-smart.handling-notifications.v1';
const ANDROID_CHANNEL_ID = 'handling-reminders';

let notificationQueue: Promise<void> = Promise.resolve();

export async function getHandlingNotificationPermissionStatus(): Promise<NotificationPermissionStatus> {
  const permissions = await getPermissionsAsync();
  if (permissions.granted) return 'granted';
  return permissions.status === 'denied' ? 'denied' : 'undetermined';
}

export async function requestHandlingNotificationPermission(): Promise<NotificationPermissionStatus> {
  await ensureAndroidNotificationChannel();
  const currentStatus = await getHandlingNotificationPermissionStatus();
  if (currentStatus === 'granted') return currentStatus;

  const permissions = await requestPermissionsAsync();
  if (permissions.granted) return 'granted';
  return permissions.status === 'denied' ? 'denied' : 'undetermined';
}

export function syncHandlingNotifications(
  userId: string,
  handlingData: RemoteHandlingData,
): Promise<void> {
  return runSerialized(() => syncHandlingNotificationsInternal(userId, handlingData));
}

export function clearHandlingNotifications(userId: string): Promise<void> {
  return runSerialized(async () => {
    const store = await loadReminderStore(userId);
    for (const reminder of Object.values(store.reminders)) {
      await cancelReminder(reminder.notificationId);
    }
    await AsyncStorage.removeItem(getStorageKey(userId));
  });
}

async function syncHandlingNotificationsInternal(
  userId: string,
  handlingData: RemoteHandlingData,
): Promise<void> {
  if (!userId) throw new Error('Não é possível agendar notificações sem usuário autenticado.');
  if (await getHandlingNotificationPermissionStatus() !== 'granted') return;

  await ensureAndroidNotificationChannel();
  const store = await loadReminderStore(userId);
  const scheduledHandlings = new Map<string, { dueDate: string; type: HandlingReminderType }>();
  const pendingHandlingIds = new Set(
    handlingData.participants
      .filter((participant) => participant.status === 'pending')
      .map((participant) => participant.handling_id),
  );

  for (const handling of handlingData.handlings) {
    if (!pendingHandlingIds.has(handling.id)) continue;
    if (!isIsoDate(handling.scheduled_date)) {
      throw new Error(`O manejo ${handling.id} tem uma data prevista inválida.`);
    }
    scheduledHandlings.set(handling.id, {
      dueDate: handling.scheduled_date,
      type: handling.type,
    });
  }

  for (const [handlingId, reminder] of Object.entries(store.reminders)) {
    const handling = scheduledHandlings.get(handlingId);
    if (handling && handling.dueDate === reminder.dueDate) continue;

    await cancelReminder(reminder.notificationId);
    delete store.reminders[handlingId];
    await saveReminderStore(userId, store);
  }

  for (const [handlingId, handling] of scheduledHandlings) {
    if (store.reminders[handlingId]?.dueDate === handling.dueDate) continue;

    const dueAt = getReminderDate(handling.dueDate);
    const shouldNotifyImmediately = dueAt.getTime() <= Date.now();
    const notificationId = await scheduleNotificationAsync({
      content: {
        title: `Manejo previsto: ${getHandlingLabel(handling.type)}`,
        body: getReminderBody(handling.dueDate, shouldNotifyImmediately),
        data: { handlingId, userId },
      },
      trigger: shouldNotifyImmediately
        ? { channelId: ANDROID_CHANNEL_ID }
        : {
          type: SchedulableTriggerInputTypes.DATE,
          date: dueAt,
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
    });

    store.reminders[handlingId] = {
      dueDate: handling.dueDate,
      notificationId,
      delivery: shouldNotifyImmediately ? 'immediate' : 'scheduled',
    };
    await saveReminderStore(userId, store);
  }
}

function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const result = notificationQueue.then(task);
  notificationQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Lembretes de manejo',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#1B5E20',
  });
}

async function loadReminderStore(userId: string): Promise<ReminderStore> {
  const savedStore = await AsyncStorage.getItem(getStorageKey(userId));
  if (savedStore === null) return { version: 1, reminders: {} };

  const parsedStore: unknown = JSON.parse(savedStore);
  if (!isReminderStore(parsedStore)) {
    throw new Error('O agendamento local de notificações está em um formato inválido.');
  }
  return parsedStore;
}

async function saveReminderStore(userId: string, store: ReminderStore): Promise<void> {
  await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(store));
}

function getStorageKey(userId: string): string {
  if (!userId) throw new Error('Não é possível acessar notificações sem usuário autenticado.');
  return `${STORAGE_KEY_PREFIX}.${userId}`;
}

function isReminderStore(value: unknown): value is ReminderStore {
  if (!value || typeof value !== 'object') return false;
  const store = value as Record<string, unknown>;
  if (
    store.version !== 1
    || !store.reminders
    || typeof store.reminders !== 'object'
    || Array.isArray(store.reminders)
  ) {
    return false;
  }

  return Object.values(store.reminders).every((reminder) => {
    if (!reminder || typeof reminder !== 'object') return false;
    const entry = reminder as Record<string, unknown>;
    return typeof entry.dueDate === 'string'
      && typeof entry.notificationId === 'string'
      && (entry.delivery === 'scheduled' || entry.delivery === 'immediate');
  });
}

async function cancelReminder(notificationId: string): Promise<void> {
  await cancelScheduledNotificationAsync(notificationId);
  await dismissNotificationAsync(notificationId);
}

function getReminderDate(dueDate: string): Date {
  const [year, month, day] = dueDate.split('-').map(Number);
  return new Date(year, month - 1, day, 9, 0, 0, 0);
}

function getReminderBody(dueDate: string, notifyImmediately: boolean): string {
  const [year, month, day] = dueDate.split('-');
  const formattedDate = `${day}/${month}/${year}`;
  if (notifyImmediately && dueDate < getTodayIsoDate()) {
    return `Manejo atrasado desde ${formattedDate}. Toque para abrir os detalhes.`;
  }
  if (notifyImmediately) {
    return 'O manejo está previsto para hoje. Toque para abrir os detalhes.';
  }
  return `Data prevista: ${formattedDate}. Toque para abrir os detalhes.`;
}

function getTodayIsoDate(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year
    && date.getMonth() === month - 1
    && date.getDate() === day;
}

function getHandlingLabel(type: HandlingReminderType): string {
  const labels: Record<HandlingReminderType, string> = {
    vaccination: 'Vacinação',
    deworming: 'Vermifugação',
    insemination: 'Inseminação',
    birth: 'Parto',
    drying: 'Secagem',
  };
  return labels[type];
}
