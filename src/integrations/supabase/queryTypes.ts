import type { QueryData } from '@supabase/supabase-js';

/**
 * Força override de campos críticos vindos do Supabase generator
 * (principalmente status, que vem como string genérica)
 */
export type OverrideField<T, K extends keyof T, V> = Omit<T, K> & {
  [P in K]: V;
};