import type { HandlingFormData } from '../components/HandlingRegistrationScreen';
import { ConcurrencyConflictError } from './concurrency';
import { getSupabaseClient } from '../lib/supabase';

export type DatabaseHandlingType =
  | 'vaccination'
  | 'deworming'
  | 'insemination'
  | 'birth'
  | 'drying';
export type DatabaseHandlingStatus = 'scheduled' | 'completed';
export type DatabaseParticipantStatus = 'pending' | 'completed';

export interface HandlingRecord {
  id: string;
  user_id: string;
  type: DatabaseHandlingType;
  scope: 'individual' | 'collective';
  scheduled_date: string;
  performed_date: string | null;
  status: DatabaseHandlingStatus;
  notes: string | null;
  version: number;
}

export interface HandlingParticipantRecord {
  user_id: string;
  handling_id: string;
  animal_id: string;
  status: DatabaseParticipantStatus;
  performed_date: string | null;
}

export interface RemoteHandlingData {
  handlings: HandlingRecord[];
  participants: HandlingParticipantRecord[];
}

const PAGE_SIZE = 500;
const HANDLING_COLUMNS = 'id,user_id,type,scope,scheduled_date,performed_date,status,notes,version';
const PARTICIPANT_COLUMNS = 'user_id,handling_id,animal_id,status,performed_date';

const TYPE_TO_DATABASE: Record<HandlingFormData['type'], DatabaseHandlingType> = {
  Vacinação: 'vaccination',
  Vermifugação: 'deworming',
  Inseminação: 'insemination',
  Parto: 'birth',
  Secagem: 'drying',
};

export async function listHandlingData(userId: string): Promise<RemoteHandlingData> {
  const handlings: HandlingRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await getSupabaseClient()
      .from('handlings')
      .select(HANDLING_COLUMNS)
      .eq('user_id', userId)
      .order('scheduled_date', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('O Supabase retornou uma lista de manejos inválida.');
    handlings.push(...data.map(parseHandlingRecord));
    if (data.length < PAGE_SIZE) break;
  }

  if (handlings.length === 0) return { handlings, participants: [] };

  const handlingIds = handlings.map((handling) => handling.id);
  const participants: HandlingParticipantRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await getSupabaseClient()
      .from('handling_animals')
      .select(PARTICIPANT_COLUMNS)
      .eq('user_id', userId)
      .in('handling_id', handlingIds)
      .order('handling_id', { ascending: true })
      .order('animal_id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('O Supabase retornou uma lista de participantes inválida.');
    participants.push(...data.map(parseHandlingParticipant));
    if (data.length < PAGE_SIZE) break;
  }

  return { handlings, participants };
}

export async function createHandling(
  formData: HandlingFormData,
  userId: string,
  handlingId?: string,
): Promise<string> {
  const draft = createHandlingDraft(userId, handlingId ?? '', formData);

  const rpcArguments = {
    p_type: draft.handling.type,
    p_scope: draft.handling.scope,
    p_scheduled_date: draft.handling.scheduled_date,
    p_status: draft.handling.status,
    p_performed_date: draft.handling.performed_date,
    p_notes: draft.handling.notes,
    p_participants: draft.participants.map((participant) => ({
      animal_id: participant.animal_id,
      status: participant.status,
      performed_date: participant.performed_date,
    })),
  };
  const { data, error } = handlingId
    ? await getSupabaseClient().rpc('create_handling_with_animals_idempotent', {
      p_handling_id: handlingId,
      ...rpcArguments,
    })
    : await getSupabaseClient().rpc('create_handling_with_animals', rpcArguments);

  if (error) throw error;
  if (typeof data !== 'string') throw new Error('O Supabase não retornou o identificador do manejo criado.');
  return data;
}

export function createHandlingDraft(
  userId: string,
  handlingId: string,
  formData: HandlingFormData,
): { handling: HandlingRecord; participants: HandlingParticipantRecord[] } {
  const targetAnimalIds = [...new Set(formData.targetAnimalIds)];
  if (targetAnimalIds.length === 0 || targetAnimalIds.length !== formData.targetAnimalIds.length) {
    throw new Error('Selecione uma lista válida de animais para o manejo.');
  }
  if (formData.scope === 'individual' && targetAnimalIds.length !== 1) {
    throw new Error('Um manejo individual deve ter exatamente um animal.');
  }

  const pendingAnimalIds = new Set(formData.executionSummary?.pendingAnimalIds ?? []);
  if ([...pendingAnimalIds].some((animalId) => !targetAnimalIds.includes(animalId))) {
    throw new Error('A lista de animais pendentes não corresponde aos participantes do manejo.');
  }

  const isPerformed = formData.status === 'Realizado';
  const participants: HandlingParticipantRecord[] = targetAnimalIds.map((animalId) => {
    const isPending = !isPerformed || pendingAnimalIds.has(animalId);
    return {
      user_id: userId,
      handling_id: handlingId,
      animal_id: animalId,
      status: isPending ? 'pending' : 'completed',
      performed_date: isPerformed && !isPending ? formData.scheduledDate : null,
    };
  });

  return {
    handling: {
      id: handlingId,
      user_id: userId,
      type: TYPE_TO_DATABASE[formData.type],
      scope: formData.scope === 'coletivo' ? 'collective' : 'individual',
      scheduled_date: formData.scheduledDate,
      performed_date: isPerformed ? formData.scheduledDate : null,
      status: isPerformed ? 'completed' : 'scheduled',
      notes: formData.notes.trim() || null,
      version: 1,
    },
    participants,
  };
}

export async function completeHandling(
  handlingId: string,
  performedDate: string,
  expectedVersion: number,
): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('complete_handling_if_version_matches', {
    p_handling_id: handlingId,
    p_performed_date: performedDate,
    p_expected_version: expectedVersion,
  });

  if (error) {
    if (error.code === '40001') {
      throw new ConcurrencyConflictError('handling', handlingId);
    }
    throw error;
  }
  if (typeof data !== 'number' || !Number.isInteger(data) || data < 1) {
    throw new Error('O Supabase não retornou a nova versão do manejo.');
  }
  return data;
}

function parseHandlingRecord(value: unknown): HandlingRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('O Supabase retornou um manejo em formato inválido.');
  }

  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== 'string'
    || typeof row.user_id !== 'string'
    || !isHandlingType(row.type)
    || (row.scope !== 'individual' && row.scope !== 'collective')
    || typeof row.scheduled_date !== 'string'
    || (typeof row.performed_date !== 'string' && row.performed_date !== null)
    || (row.status !== 'scheduled' && row.status !== 'completed')
    || (typeof row.notes !== 'string' && row.notes !== null)
    || typeof row.version !== 'number'
    || !Number.isInteger(row.version)
    || row.version < 1
  ) {
    throw new Error('O Supabase retornou um manejo em formato inválido.');
  }

  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type,
    scope: row.scope,
    scheduled_date: row.scheduled_date,
    performed_date: row.performed_date,
    status: row.status,
    notes: row.notes,
    version: row.version,
  };
}

function parseHandlingParticipant(value: unknown): HandlingParticipantRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('O Supabase retornou um participante de manejo em formato inválido.');
  }

  const row = value as Record<string, unknown>;
  if (
    typeof row.user_id !== 'string'
    || typeof row.handling_id !== 'string'
    || typeof row.animal_id !== 'string'
    || (row.status !== 'pending' && row.status !== 'completed')
    || (typeof row.performed_date !== 'string' && row.performed_date !== null)
  ) {
    throw new Error('O Supabase retornou um participante de manejo em formato inválido.');
  }

  return {
    user_id: row.user_id,
    handling_id: row.handling_id,
    animal_id: row.animal_id,
    status: row.status,
    performed_date: row.performed_date,
  };
}

function isHandlingType(value: unknown): value is DatabaseHandlingType {
  return value === 'vaccination'
    || value === 'deworming'
    || value === 'insemination'
    || value === 'birth'
    || value === 'drying';
}
