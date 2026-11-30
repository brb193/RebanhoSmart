import { getSupabaseClient } from '../lib/supabase';

export interface ConsultationAnimal {
  tagNumber: string;
  name?: string;
  category: string;
  detail: string;
}

export interface ConsultationResponse {
  text: string;
  relatedAnimals: ConsultationAnimal[];
}

export async function askSmartConsultation(question: string): Promise<ConsultationResponse> {
  const normalizedQuestion = question.trim();
  if (!normalizedQuestion || normalizedQuestion.length > 500) {
    throw new Error('A pergunta deve ter entre 1 e 500 caracteres.');
  }

  const { data, error } = await getSupabaseClient().functions.invoke('smart-consultation', {
    body: { question: normalizedQuestion },
  });

  if (error) throw error;
  if (!data || typeof data !== 'object') {
    throw new Error('A consulta retornou uma resposta inválida.');
  }

  const response = data as Record<string, unknown>;
  if (
    typeof response.text !== 'string'
    || !Array.isArray(response.relatedAnimals)
    || !response.relatedAnimals.every(isConsultationAnimal)
  ) {
    throw new Error('A consulta retornou uma resposta inválida.');
  }

  return {
    text: response.text,
    relatedAnimals: response.relatedAnimals,
  };
}

function isConsultationAnimal(value: unknown): value is ConsultationAnimal {
  if (!value || typeof value !== 'object') return false;
  const animal = value as Record<string, unknown>;

  return typeof animal.tagNumber === 'string'
    && (typeof animal.name === 'string' || animal.name === undefined)
    && typeof animal.category === 'string'
    && typeof animal.detail === 'string';
}
