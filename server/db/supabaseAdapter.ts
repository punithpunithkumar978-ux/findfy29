import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { FirestoreClientAdapter } from './firestoreRepository.ts';

function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function withTimeout<T>(promiseLike: PromiseLike<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    Promise.resolve(promiseLike).then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export class SupabaseAdapter implements FirestoreClientAdapter {
  private readonly client: SupabaseClient;
  private readonly tableName: string;

  constructor(options: { supabaseUrl: string; serviceRoleKey: string; tableName?: string }) {
    this.tableName = options.tableName ?? 'findly_records';
    this.client = createClient(options.supabaseUrl, options.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  async probe(): Promise<void> {
    const { error } = await withTimeout(
      this.client.from(this.tableName).select('id').limit(1),
      4000,
      'Supabase connectivity probe'
    );
    if (error) {
      throw new Error(error.message || 'Supabase probe failed');
    }
  }

  async loadCollection<T extends { id: string }>(collectionName: string): Promise<T[]> {
    const pageSize = 1000;
    let offset = 0;
    const all: T[] = [];

    while (true) {
      const { data, error } = await withTimeout(
        this.client
          .from(this.tableName)
          .select('id, data')
          .eq('collection', collectionName)
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1),
        6000,
        `Supabase load ${collectionName}`
      );
      if (error) {
        throw new Error(error.message || `Failed loading ${collectionName} from Supabase`);
      }
      const rows = (data || []) as Array<{ id: string; data: Record<string, unknown> }>;
      for (const row of rows) {
        all.push({ ...(row.data as Omit<T, 'id'>), id: row.id } as T);
      }
      if (rows.length < pageSize) break;
      offset += pageSize;
    }

    return all;
  }

  async loadAllCollections<T extends { id: string }>(
    collectionKeys: string[]
  ): Promise<Record<string, T[]>> {
    const out: Record<string, T[]> = {};
    for (const key of collectionKeys) {
      out[key] = [];
    }
    const allowedKeys = new Set(collectionKeys);
    const pageSize = 1000;
    let offset = 0;

    while (true) {
      const { data, error } = await withTimeout(
        this.client
          .from(this.tableName)
          .select('collection, id, data')
          .order('collection', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1),
        8000,
        'Supabase bulk collection load'
      );
      if (error) {
        throw new Error(error.message || 'Failed loading records from Supabase');
      }
      const rows = (data || []) as Array<{
        collection: string;
        id: string;
        data: Record<string, unknown>;
      }>;
      for (const row of rows) {
        if (!allowedKeys.has(row.collection)) continue;
        out[row.collection].push({ ...(row.data as Omit<T, 'id'>), id: row.id } as T);
      }
      if (rows.length < pageSize) break;
      offset += pageSize;
    }

    return out;
  }

  async commitChanges(
    ops: Array<
      | { type: 'set'; collectionName: string; id: string; data: Record<string, unknown> }
      | { type: 'delete'; collectionName: string; id: string }
    >
  ): Promise<void> {
    if (ops.length === 0) return;

    const upserts = ops
      .filter(
        (op): op is { type: 'set'; collectionName: string; id: string; data: Record<string, unknown> } =>
          op.type === 'set'
      )
      .map((op) => ({
        collection: op.collectionName,
        id: op.id,
        data: stripUndefined(op.data),
        updated_at: new Date().toISOString(),
      }));

    const CHUNK_SIZE = 200;
    for (let i = 0; i < upserts.length; i += CHUNK_SIZE) {
      const slice = upserts.slice(i, i + CHUNK_SIZE);
      const { error } = await withTimeout(
        this.client.from(this.tableName).upsert(slice, { onConflict: 'collection,id' }),
        6000,
        'Supabase upsert batch'
      );
      if (error) {
        throw new Error(error.message || 'Supabase upsert failed');
      }
    }

    const deletesByCollection = new Map<string, string[]>();
    for (const op of ops) {
      if (op.type !== 'delete') continue;
      const list = deletesByCollection.get(op.collectionName) || [];
      list.push(op.id);
      deletesByCollection.set(op.collectionName, list);
    }

    for (const [collectionName, ids] of deletesByCollection.entries()) {
      for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
        const idSlice = ids.slice(i, i + CHUNK_SIZE);
        const { error } = await withTimeout(
          this.client
            .from(this.tableName)
            .delete()
            .eq('collection', collectionName)
            .in('id', idSlice),
          6000,
          'Supabase delete batch'
        );
        if (error) {
          throw new Error(error.message || 'Supabase delete failed');
        }
      }
    }
  }
}
