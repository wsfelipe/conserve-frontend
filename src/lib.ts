import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
export const WA_CONNECTOR_URL = ((import.meta.env.VITE_WA_CONNECTOR_URL as string | undefined) ?? 'http://localhost:3000/api').replace(/\/+$/, '');
export type Professional = {
  id: string; name: string; business_name: string; avatar_url: string | null; notify_email: string | null; timezone: string;
  slot_minutes: number; min_notice_minutes: number; max_days_ahead: number; about: string;
  google_connected: boolean; google_calendar_id: string;
  wa_akg_session_id: string | null; wa_connected: boolean;
};
export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
