import type { AnimalInput } from '../components/AnimalRegistrationScreen';
import { ConcurrencyConflictError } from './concurrency';
import { getSupabaseClient } from '../lib/supabase';

export type AnimalCategory = 'cow' | 'heifer' | 'female_calf' | 'male_calf' | 'steer' | 'bull';
export type AnimalOrigin = 'born_here' | 'purchased' | 'external';
export type AnimalStatus = 'active' | 'inactive';

export interface AnimalRecord {
  id: string;
  user_id: string;
  tag_number: string;
  name: string | null;
  category: AnimalCategory;
  sex: 'female' | 'male';
  breed: string;
  birth_date: string | null;
  age_months: number | null;
  origin: AnimalOrigin;
  status: AnimalStatus;
  notes: string | null;
  photo_path: string | null;
  deleted_at: string | null;
  version: number;
}

const ANIMAL_COLUMNS = [
  'id',
  'user_id',
  'tag_number',
  'name',
  'category',
  'sex',
  'breed',
  'birth_date',
  'age_months',
  'origin',
  'status',
  'notes',
  'photo_path',
  'deleted_at',
  'version',
].join(',');

const ANIMAL_CATEGORIES: AnimalCategory[] = ['cow', 'heifer', 'female_calf', 'male_calf', 'steer', 'bull'];
const ANIMAL_ORIGINS: AnimalOrigin[] = ['born_here', 'purchased', 'external'];
const ANIMAL_STATUSES: AnimalStatus[] = ['active', 'inactive'];

const CATEGORY_TO_DATABASE: Record<AnimalInput['category'], AnimalCategory> = {
  Vaca: 'cow',
  Novilha: 'heifer',
  Bezerra: 'female_calf',
  Bezerro: 'male_calf',
  Garrote: 'steer',
  Touro: 'bull',
};

const ORIGIN_TO_DATABASE: Record<AnimalInput['origin'], AnimalOrigin> = {
  'Nascido no Local': 'born_here',
  Comprado: 'purchased',
  Externo: 'external',
};

function toDatabaseAnimal(input: AnimalInput) {
  return {
    tag_number: input.tagNumber,
    name: input.name?.trim() || null,
    category: CATEGORY_TO_DATABASE[input.category],
    sex: input.gender === 'Fêmea' ? 'female' as const : 'male' as const,
    breed: input.breed,
    birth_date: toDatabaseDate(input.birthDate),
    age_months: input.ageMonths,
    origin: ORIGIN_TO_DATABASE[input.origin],
    status: input.status === 'Ativo' ? 'active' as const : 'inactive' as const,
    notes: input.notes?.trim() || null,
  };
}

function toDatabaseDate(value?: string): string | null {
  if (!value) return null;

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) throw new Error('Informe a data de nascimento no formato DD/MM/AAAA.');

  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
}

export async function listAnimals(userId: string): Promise<AnimalRecord[]> {
  const { data, error } = await getSupabaseClient()
    .from('animals')
    .select(ANIMAL_COLUMNS)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('tag_number', { ascending: true });

  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('O Supabase retornou uma lista de animais inválida.');
  return data.map(parseAnimalRecord);
}

export async function saveAnimal(
  userId: string,
  animalId: string | null,
  input: AnimalInput,
  expectedVersion: number | null,
  newAnimalId?: string,
): Promise<AnimalRecord> {
  const client = getSupabaseClient();
  const animal = toDatabaseAnimal(input);

  if (animalId) {
    if (expectedVersion === null) {
      throw new Error('A versão atual do animal é necessária para atualizá-lo.');
    }

    const { data, error } = await client
      .from('animals')
      .update(animal)
      .eq('id', animalId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .eq('version', expectedVersion)
      .select(ANIMAL_COLUMNS)
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new ConcurrencyConflictError('animal', animalId);
    return parseAnimalRecord(data);
  }

  if (expectedVersion !== null) {
    throw new Error('Uma nova inclusão não deve ter versão esperada.');
  }

  const { data, error } = await client
    .from('animals')
    .insert({ ...animal, ...(newAnimalId ? { id: newAnimalId } : {}), user_id: userId })
    .select(ANIMAL_COLUMNS)
    .single();

  if (error) {
    if (newAnimalId && error.code === '23505') {
      const { data: existing, error: lookupError } = await client
        .from('animals')
        .select(ANIMAL_COLUMNS)
        .eq('id', newAnimalId)
        .eq('user_id', userId)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (existing) return parseAnimalRecord(existing);
    }
    throw error;
  }
  return parseAnimalRecord(data);
}

export function createAnimalRecordDraft(
  userId: string,
  animalId: string,
  input: AnimalInput,
  version = 1,
): AnimalRecord {
  return {
    id: animalId,
    user_id: userId,
    ...toDatabaseAnimal(input),
    photo_path: null,
    deleted_at: null,
    version,
  };
}

export async function softDeleteAnimal(
  userId: string,
  animalId: string,
  expectedVersion: number,
  deletedAt = new Date().toISOString(),
): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from('animals')
    .update({ deleted_at: deletedAt })
    .eq('id', animalId)
    .eq('user_id', userId)
    .eq('version', expectedVersion)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new ConcurrencyConflictError('animal', animalId);
}

function parseAnimalRecord(value: unknown): AnimalRecord {
  if (!value || typeof value !== 'object') {
    throw new Error('O Supabase retornou um animal em formato inválido.');
  }

  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== 'string'
    || typeof row.user_id !== 'string'
    || typeof row.tag_number !== 'string'
    || (typeof row.name !== 'string' && row.name !== null)
    || !isOneOf(row.category, ANIMAL_CATEGORIES)
    || (row.sex !== 'female' && row.sex !== 'male')
    || typeof row.breed !== 'string'
    || (typeof row.birth_date !== 'string' && row.birth_date !== null)
    || (typeof row.age_months !== 'number' && row.age_months !== null)
    || !isOneOf(row.origin, ANIMAL_ORIGINS)
    || !isOneOf(row.status, ANIMAL_STATUSES)
    || (typeof row.notes !== 'string' && row.notes !== null)
    || (typeof row.photo_path !== 'string' && row.photo_path !== null)
    || (typeof row.deleted_at !== 'string' && row.deleted_at !== null)
    || typeof row.version !== 'number'
    || !Number.isInteger(row.version)
    || row.version < 1
  ) {
    throw new Error('O Supabase retornou um animal em formato inválido.');
  }

  return {
    id: row.id,
    user_id: row.user_id,
    tag_number: row.tag_number,
    name: row.name,
    category: row.category,
    sex: row.sex,
    breed: row.breed,
    birth_date: row.birth_date,
    age_months: row.age_months,
    origin: row.origin,
    status: row.status,
    notes: row.notes,
    photo_path: row.photo_path,
    deleted_at: row.deleted_at,
    version: row.version,
  };
}

function isOneOf<T extends string>(value: unknown, values: T[]): value is T {
  return typeof value === 'string' && values.some((candidate) => candidate === value);
}
