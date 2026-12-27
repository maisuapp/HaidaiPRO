import type {
  AuditCategory,
  AuditEntry,
  HaidaiConfigState,
  HaidaiSnapshot,
  MonthSchedule,
  ShiftHandover,
} from '../types';
import { getSupabaseClient } from './supabase';

export class VersionConflictError extends Error {
  constructor(message = 'VERSION_CONFLICT') {
    super(message);
    this.name = 'VersionConflictError';
  }
}

const STATE_ROW_ID = 'main';

export async function fetchRemoteSnapshot(): Promise<HaidaiSnapshot | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const [stateRes, monthsRes, handoversRes, auditRes] = await Promise.all([
    supabase.from('haidai_state').select('*').eq('id', STATE_ROW_ID).maybeSingle(),
    supabase.from('haidai_months').select('*').order('month_key', { ascending: true }),
    supabase
      .from('haidai_handovers')
      .select('*')
      .order('date_key', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('haidai_audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  if (stateRes.error) throw stateRes.error;
  if (monthsRes.error) throw monthsRes.error;
  if (handoversRes.error) throw handoversRes.error;
  if (auditRes.error) throw auditRes.error;

  const months: Record<string, MonthSchedule> = {};
  for (const row of monthsRes.data ?? []) {
    months[row.month_key] = {
      monthKey: row.month_key,
      status: row.status === 'PUBLICADO' ? 'PUBLICADO' : 'RASCUNHO',
      publishedAt: row.published_at ?? undefined,
      publishedBy: row.published_by ?? undefined,
      cells: (row.cells ?? {}) as Record<string, Record<string, string>>,
      version: row.version ?? 1,
      updatedBy: row.updated_by ?? 'Sistema',
      updatedAt: row.updated_at ?? new Date().toISOString(),
    };
  }

  const handovers: ShiftHandover[] = (handoversRes.data ?? []).map((row) => ({
    id: row.id,
    dateKey: row.date_key,
    shiftFrom: row.shift_from === 'NIGHT' ? 'NIGHT' : 'DAY',
    shiftTo: row.shift_to === 'NIGHT' ? 'NIGHT' : 'DAY',
    notes: row.notes ?? '',
    openIssues: row.open_issues ?? '',
    author: row.author ?? 'Sistema',
    version: row.version ?? 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  const auditLog: AuditEntry[] = (auditRes.data ?? []).map((row) => ({
    id: row.id,
    dateKey: row.date_key ?? undefined,
    action: row.action,
    category: (row.category ?? 'GERAL') as AuditCategory,
    summary: row.summary,
    details: (row.details ?? {}) as Record<string, unknown>,
    actor: row.actor ?? 'Sistema',
    createdAt: row.created_at,
  }));

  if (!stateRes.data) {
    return null;
  }

  return {
    config: stateRes.data.payload as HaidaiConfigState,
    stateMeta: {
      stateVersion: stateRes.data.version ?? 1,
      updatedBy: stateRes.data.updated_by ?? 'Sistema',
      updatedAt: stateRes.data.updated_at ?? new Date().toISOString(),
    },
    months,
    handovers,
    auditLog,
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function saveRemoteConfig(
  config: HaidaiConfigState,
  expectedVersion: number,
  updatedBy: string,
  forceOverwrite = false,
): Promise<{ version: number; updatedAt: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase não configurado.');

  if (expectedVersion <= 0 || forceOverwrite) {
    const { data, error } = await supabase
      .from('haidai_state')
      .upsert(
        {
          id: STATE_ROW_ID,
          payload: config,
          version: Math.max(1, expectedVersion),
          updated_by: updatedBy,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' },
      )
      .select('version, updated_at')
      .single();
    if (error) throw error;
    return { version: data.version, updatedAt: data.updated_at };
  }

  // Optimistic locking: update only if current version matches expectedVersion
  const { data, error } = await supabase
    .from('haidai_state')
    .update({
      payload: config,
      version: expectedVersion, // trigger verifies old.version = new.version and bumps +1
      updated_by: updatedBy,
    })
    .eq('id', STATE_ROW_ID)
    .eq('version', expectedVersion)
    .select('version, updated_at');

  if (error) {
    if (error.code === '40001' || error.message.includes('VERSION_CONFLICT')) {
      throw new VersionConflictError();
    }
    throw error;
  }

  if (!data || data.length === 0) {
    // Check if row doesn't exist yet
    const { data: existing } = await supabase
      .from('haidai_state')
      .select('id, version')
      .eq('id', STATE_ROW_ID)
      .maybeSingle();
    if (!existing) {
      return saveRemoteConfig(config, 0, updatedBy, true);
    }
    throw new VersionConflictError();
  }

  return { version: data[0].version, updatedAt: data[0].updated_at };
}

export async function saveRemoteMonth(
  month: MonthSchedule,
  expectedVersion: number,
  updatedBy: string,
  forceInsert = false,
): Promise<{ version: number; updatedAt: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase não configurado.');

  if (expectedVersion <= 0 || forceInsert) {
    const { data: existing } = await supabase
      .from('haidai_months')
      .select('version')
      .eq('month_key', month.monthKey)
      .maybeSingle();

    if (!existing) {
      const { data, error } = await supabase
        .from('haidai_months')
        .insert({
          month_key: month.monthKey,
          status: month.status,
          published_at: month.publishedAt ?? null,
          published_by: month.publishedBy ?? null,
          cells: month.cells,
          version: 1,
          updated_by: updatedBy,
        })
        .select('version, updated_at')
        .single();
      if (error) throw error;
      return { version: data.version, updatedAt: data.updated_at };
    }
    if (!forceInsert) {
      throw new VersionConflictError();
    }
    const { data, error } = await supabase
      .from('haidai_months')
      .update({
        status: month.status,
        published_at: month.publishedAt ?? null,
        published_by: month.publishedBy ?? null,
        cells: month.cells,
        version: existing.version,
        updated_by: updatedBy,
      })
      .eq('month_key', month.monthKey)
      .eq('version', existing.version)
      .select('version, updated_at')
      .single();
    if (error) throw error;
    return { version: data.version, updatedAt: data.updated_at };
  }

  const { data, error } = await supabase
    .from('haidai_months')
    .update({
      status: month.status,
      published_at: month.publishedAt ?? null,
      published_by: month.publishedBy ?? null,
      cells: month.cells,
      version: expectedVersion,
      updated_by: updatedBy,
    })
    .eq('month_key', month.monthKey)
    .eq('version', expectedVersion)
    .select('version, updated_at');

  if (error) {
    if (error.code === '40001' || error.message.includes('VERSION_CONFLICT')) {
      throw new VersionConflictError();
    }
    throw error;
  }

  if (!data || data.length === 0) {
    throw new VersionConflictError();
  }

  return { version: data[0].version, updatedAt: data[0].updated_at };
}

export async function insertRemoteHandover(
  handover: Omit<ShiftHandover, 'id' | 'version' | 'createdAt' | 'updatedAt'>,
): Promise<ShiftHandover> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase não configurado.');
  const { data, error } = await supabase
    .from('haidai_handovers')
    .insert({
      date_key: handover.dateKey,
      shift_from: handover.shiftFrom,
      shift_to: handover.shiftTo,
      notes: handover.notes,
      open_issues: handover.openIssues,
      author: handover.author,
    })
    .select('*')
    .single();
  if (error) throw error;
  return {
    id: data.id,
    dateKey: data.date_key,
    shiftFrom: data.shift_from === 'NIGHT' ? 'NIGHT' : 'DAY',
    shiftTo: data.shift_to === 'NIGHT' ? 'NIGHT' : 'DAY',
    notes: data.notes,
    openIssues: data.open_issues,
    author: data.author,
    version: data.version,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function insertRemoteAudit(
  entry: Omit<AuditEntry, 'id' | 'createdAt'>,
): Promise<AuditEntry | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('haidai_audit_log')
    .insert({
      date_key: entry.dateKey ?? null,
      action: entry.action,
      category: entry.category,
      summary: entry.summary,
      details: entry.details,
      actor: entry.actor,
    })
    .select('*')
    .single();
  if (error) return null;
  return {
    id: data.id,
    dateKey: data.date_key ?? undefined,
    action: data.action,
    category: data.category as AuditCategory,
    summary: data.summary,
    details: (data.details ?? {}) as Record<string, unknown>,
    actor: data.actor,
    createdAt: data.created_at,
  };
}

export function subscribeRealtimeChanges(onChange: () => void): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel('haidai-live-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'haidai_state' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'haidai_months' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'haidai_handovers' }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'haidai_audit_log' }, onChange)
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
