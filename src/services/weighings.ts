import { getSupabaseClient } from '../lib/supabase';

export interface WeighingRecord {
  id: string;
  user_id: string;
  animal_id: string;
  weight_kg: number;
  weighed_on: string;
  created_at: string;
}

const WEIGHING_COLUMNS = 'id,user_id,animal_id,weight_kg,weighed_on,created_at';
const PAGE_SIZE = 500;

export async function listWeighings(
  userId: string,
  animalIds: string[],
): Promise<WeighingRecord[]> {
  if (animalIds.length === 0) return [];

  const weighings: WeighingRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error, status } = await getSupabaseClient()
      .from('weighings')
      .select(WEIGHING_COLUMNS)
      .eq('user_id', userId)
      .in('animal_id', animalIds)
      .order('weighed_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1)
      .setHeader('Accept', 'application/json');

    if (status === 0) {
      throw new Error(
        'Falha de transporte ao consultar pesagens. O app não recebeu uma resposta HTTP válida.',
      );
    }
    if (error) {
      const code = getSafePostgrestCode(error);
      throw new Error(
        `Falha HTTP ${status} ao consultar pesagens${code ? ` (código ${code})` : ''}.`,
      );
    }
    if (!Array.isArray(data)) {
      throw new Error(
        `Resposta inválida ao consultar pesagens: esperado array, recebido ${describePayloadShape(data)} (HTTP ${status}).`,
      );
    }
    weighings.push(...data.map(parseWeighingRecord));
    if (data.length < PAGE_SIZE) return weighings;
  }
}

function getSafePostgrestCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as Record<string, unknown>).code;
  return typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : null;
}

function describePayloadShape(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return `objeto com ${Object.keys(value).length} campos`;
  return typeof value;
}

export async function saveWeighing(
  userId: string,
  animalId: string,
  weight: number,
  date: string,
  weighingId: string,
): Promise<WeighingRecord> {
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new Error('Informe um peso maior que zero.');
  }

  const payload = {
    id: weighingId,
    user_id: userId,
    animal_id: animalId,
    weight_kg: weight,
    weighed_on: toDatabaseDate(date),
  };
  const { data, error } = await getSupabaseClient()
    .from('weighings')
    .upsert(payload, { onConflict: 'id' })
    .select(WEIGHING_COLUMNS)
    .single();

  if (error) throw error;
  return parseWeighingRecord(data);
}

export function createWeighingRecordDraft(
  userId: string,
  animalId: string,
  weight: number,
  date: string,
  weighingId: string,
  createdAt = new Date().toISOString(),
): WeighingRecord {
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new Error('Informe um peso maior que zero.');
  }

  return {
    id: weighingId,
    user_id: userId,
    animal_id: animalId,
    weight_kg: weight,
    weighed_on: toDatabaseDate(date),
    created_at: createdAt,
  };
}

function toDatabaseDate(value: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) throw new Error('Informe a data no formato DD/MM/AAAA.');

  const [, dayText, monthText, yearText] = match;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    throw new Error('Informe uma data válida.');
  }

  return `${yearText}-${monthText}-${dayText}`;
}

function parseWeighingRecord(value: unknown): WeighingRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('O Supabase retornou uma pesagem em formato inválido.');
  }

  const row = value as Record<string, unknown>;
  const weight = typeof row.weight_kg === 'number'
    ? row.weight_kg
    : typeof row.weight_kg === 'string' ? Number(row.weight_kg) : Number.NaN;

  if (
    typeof row.id !== 'string'
    || typeof row.user_id !== 'string'
    || typeof row.animal_id !== 'string'
    || !Number.isFinite(weight)
    || weight <= 0
    || typeof row.weighed_on !== 'string'
    || typeof row.created_at !== 'string'
  ) {
    throw new Error('O Supabase retornou uma pesagem em formato inválido.');
  }

  return {
    id: row.id,
    user_id: row.user_id,
    animal_id: row.animal_id,
    weight_kg: weight,
    weighed_on: row.weighed_on,
    created_at: row.created_at,
  };
}
