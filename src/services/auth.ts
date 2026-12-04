import type { Session } from '@supabase/supabase-js';

import { getSupabaseClient } from '../lib/supabase';
import { isNetworkUnavailable } from './network';

export interface RegistrationResult {
  requiresEmailConfirmation: boolean;
}

function isJsonParseError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return message.includes('json parse error') || message.includes('unexpected end of input');
}

async function recoverRegistrationSession(
  email: string,
  password: string,
  signupError: unknown,
): Promise<{ result: RegistrationResult; session: Session | null }> {
  const { data, error } = await getSupabaseClient().auth.signInWithPassword({
    email,
    password,
  });

  if (error?.message.toLowerCase().includes('email not confirmed')) {
    return { result: { requiresEmailConfirmation: true }, session: null };
  }
  if (error) throw error;
  if (!data.session) throw signupError;

  return {
    result: { requiresEmailConfirmation: false },
    session: data.session,
  };
}

export async function signInWithEmail(email: string, password: string): Promise<Session> {
  const { data, error } = await getSupabaseClient().auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;
  if (!data.session) throw new Error('A sessão não foi iniciada.');

  return data.session;
}

export async function registerWithEmail(
  fullName: string,
  email: string,
  password: string,
): Promise<{ result: RegistrationResult; session: Session | null }> {
  const client = getSupabaseClient();
  let response: Awaited<ReturnType<typeof client.auth.signUp>>;
  try {
    response = await client.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
      },
    });
  } catch (error: unknown) {
    if (!isJsonParseError(error)) throw error;
    return recoverRegistrationSession(email, password, error);
  }

  if (response.error) {
    if (!isJsonParseError(response.error)) throw response.error;
    return recoverRegistrationSession(email, password, response.error);
  }
  const { data } = response;
  if (!data.user) throw new Error('O cadastro não retornou um usuário.');

  return {
    result: { requiresEmailConfirmation: data.session === null },
    session: data.session,
  };
}

export async function ensureUserProfile(session: Session): Promise<void> {
  const metadataName = session.user.user_metadata.full_name;
  let fullName = typeof metadataName === 'string' ? metadataName.trim() : '';

  if (!fullName) {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('profiles')
      .select('full_name')
      .eq('user_id', session.user.id)
      .maybeSingle();

    if (error) throw error;
    if (typeof data?.full_name === 'string' && data.full_name.trim()) return;

    const emailName = session.user.email?.split('@')[0]?.trim();
    if (!emailName) {
      throw new Error('Não foi possível determinar o nome para o perfil da conta.');
    }
    fullName = emailName;
  }

  const { error } = await getSupabaseClient()
    .from('profiles')
    .upsert(
      { user_id: session.user.id, full_name: fullName },
      { onConflict: 'user_id' },
    );

  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await getSupabaseClient().auth.signOut();
  if (error) throw error;
}

export function getAuthErrorMessage(error: unknown, action: 'login' | 'register'): string {
  const message = error instanceof Error ? error.message.toLowerCase() : '';

  if (isNetworkUnavailable(error)) {
    return 'Não foi possível conectar ao serviço. Verifique a internet e tente novamente.';
  }

  if (message.includes('configure expo_public_supabase')) {
    return 'O aplicativo ainda não está configurado para acessar o serviço. Verifique a configuração e tente novamente.';
  }

  if (message.includes('already registered') || message.includes('user already exists')) {
    return 'Este e-mail já está cadastrado no sistema. Faça login ou use outro e-mail.';
  }

  if (message.includes('email not confirmed')) {
    return 'Confirme seu e-mail antes de entrar.';
  }

  if (message.includes('invalid email') || (message.includes('email address') && message.includes('invalid'))) {
    return 'Informe um endereço de e-mail válido que você possa acessar.';
  }

  if (message.includes('signup_disabled') || message.includes('signups not allowed')) {
    return 'O cadastro de novas contas está desabilitado no projeto Supabase. Habilite o cadastro por e-mail nas configurações de autenticação.';
  }

  if (message.includes('rate limit') || message.includes('too many requests')) {
    return 'Muitas tentativas foram feitas em pouco tempo. Aguarde alguns minutos e tente novamente.';
  }

  if (message.includes('password should be at least') || message.includes('weak password')) {
    return 'A senha deve ter no mínimo 8 caracteres.';
  }

  if (message.includes('failed to fetch') || message.includes('network')) {
    return 'Não foi possível conectar. Verifique sua conexão e tente novamente.';
  }

  if (isJsonParseError(error)) {
    return action === 'register'
      ? 'O cadastro pode ter sido recebido, mas o aplicativo não conseguiu ler a resposta. Se sua conta aparecer no Supabase, tente entrar com esses dados; caso contrário, confira os logs de Auth antes de tentar novamente.'
      : 'O serviço de autenticação respondeu de forma incompleta. Tente novamente e, se persistir, confira os logs de Auth.';
  }

  if (action === 'login') {
    return 'Acesso não autorizado. Verifique suas credenciais e tente novamente.';
  }

  if (__DEV__ && error instanceof Error && error.message.trim()) {
    const safeDetail = error.message
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[e-mail]')
      .replace(/\s+/g, ' ')
      .slice(0, 180);
    return `Não foi possível criar a conta. Detalhe técnico: ${safeDetail}`;
  }

  return 'Não foi possível criar a conta. Confira os dados e tente novamente.';
}
