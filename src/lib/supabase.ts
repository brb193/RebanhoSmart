import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch as expoFetch, type FetchRequestInit } from 'expo/fetch';
import { Platform } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

let supabaseClient: SupabaseClient | null = null;

const transportErrorMessage =
  'Falha de transporte ao comunicar com o Supabase. Verifique a conexão de rede e tente novamente.';

const supabaseFetch: typeof fetch = async (input, init) => {
  const response = Platform.OS === 'web'
    ? await fetch(input, init)
    : await fetchWithExpo(input, init);

  if (response.status === 0) {
    throw new Error(transportErrorMessage);
  }

  return response;
};

async function fetchWithExpo(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : null;
  const url = request?.url ?? input.toString();
  const requestInit: FetchRequestInit = {
    method: init?.method ?? request?.method,
    headers: init?.headers ?? request?.headers,
    credentials: init?.credentials ?? request?.credentials,
    redirect: init?.redirect ?? request?.redirect,
    signal: init?.signal ?? request?.signal,
  };
  const body = init?.body;
  if (body !== undefined && body !== null) {
    requestInit.body = body;
  } else if (request?.body) {
    requestInit.body = await request.clone().arrayBuffer();
  }

  return expoFetch(url, requestInit);
}

export function getSupabaseClient(): SupabaseClient {
  if (supabaseClient) return supabaseClient;

  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      'Configure EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY no arquivo .env.',
    );
  }

  supabaseClient = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storage: AsyncStorage,
    },
    global: { fetch: supabaseFetch },
  });

  return supabaseClient;
}
