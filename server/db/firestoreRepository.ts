import { Firestore } from '@google-cloud/firestore';
import { getServerConfig } from '../config/env.ts';
import { logger } from '../services/logger.ts';
import { SupabaseAdapter } from './supabaseAdapter.ts';

export type PersistenceMode = 'supabase' | 'firestore' | 'memory-fallback';

export interface FirestoreClientAdapter {
  probe(): Promise<void>;
  loadCollection<T extends { id: string }>(collectionName: string): Promise<T[]>;
  loadAllCollections?<T extends { id: string }>(
    collectionKeys: string[]
  ): Promise<Record<string, T[]>>;
  commitChanges(ops: Array<
    | { type: 'set'; collectionName: string; id: string; data: Record<string, unknown> }
    | { type: 'delete'; collectionName: string; id: string }
  >): Promise<void>;
}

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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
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

export class GoogleCloudFirestoreAdapter implements FirestoreClientAdapter {
  private readonly db: Firestore;
  private readonly prefix: string;

  constructor(options?: { projectId?: string; databaseId?: string; prefix?: string }) {
    const cfg = getServerConfig();
    const projectId = options?.projectId ?? (cfg.firestoreProjectId || undefined);
    const databaseId = options?.databaseId ?? (cfg.firestoreDatabaseId || undefined);
    this.prefix = options?.prefix ?? 'findly_';
    this.db = new Firestore({
      ...(projectId ? { projectId } : {}),
      ...(databaseId ? { databaseId } : {}),
      ignoreUndefinedProperties: true,
    });
  }

  private col(collectionName: string) {
    return this.db.collection(`${this.prefix}${collectionName}`);
  }

  async probe(): Promise<void> {
    await withTimeout(this.col('organizations').limit(1).get(), 3000, 'Firestore connectivity probe');
  }

  async loadCollection<T extends { id: string }>(collectionName: string): Promise<T[]> {
    const snapshot = await withTimeout(
      this.col(collectionName).get(),
      5000,
      `Firestore load ${collectionName}`
    );
    return snapshot.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<T, 'id'>) }) as T);
  }

  async commitChanges(
    ops: Array<
      | { type: 'set'; collectionName: string; id: string; data: Record<string, unknown> }
      | { type: 'delete'; collectionName: string; id: string }
    >
  ): Promise<void> {
    if (ops.length === 0) return;
    const CHUNK_SIZE = 400;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = this.db.batch();
      const slice = ops.slice(i, i + CHUNK_SIZE);
      for (const op of slice) {
        const ref = this.col(op.collectionName).doc(op.id);
        if (op.type === 'set') {
          batch.set(ref, stripUndefined(op.data));
        } else {
          batch.delete(ref);
        }
      }
      await withTimeout(batch.commit(), 5000, 'Firestore batch commit');
    }
  }
}

export class FirestoreRepository {
  private mode: PersistenceMode = 'memory-fallback';
  private adapter: FirestoreClientAdapter | null = null;
  private initialized = false;

  public getMode(): PersistenceMode {
    return this.mode;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public resetForTests(): void {
    this.mode = 'memory-fallback';
    this.adapter = null;
    this.initialized = false;
  }

  public async initialize<T extends Record<string, Array<{ id: string }>>>(
    emptyFactory: () => T,
    collectionKeys: Array<keyof T & string>,
    customAdapter?: FirestoreClientAdapter,
    customMode: 'firestore' | 'supabase' = 'firestore'
  ): Promise<{ mode: PersistenceMode; data: T; warning?: string }> {
    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';

    // During unit/integration test runs without an explicit test adapter, use isolated memory quietly.
    if (isTestEnv && !customAdapter) {
      this.mode = 'memory-fallback';
      this.adapter = null;
      this.initialized = true;
      return { mode: 'memory-fallback', data: emptyFactory() };
    }

    const loadAllWithAdapter = async (adapter: FirestoreClientAdapter) => {
      await adapter.probe();
      const data = emptyFactory();
      if (adapter.loadAllCollections) {
        const grouped = await adapter.loadAllCollections(collectionKeys);
        for (const key of collectionKeys) {
          (data as Record<string, Array<{ id: string }>>)[key] = grouped[key] || [];
        }
        return data;
      }
      const loadedEntries = await Promise.all(
        collectionKeys.map(async (key) => {
          const rows = await adapter.loadCollection(key);
          return [key, rows] as const;
        })
      );
      for (const [key, rows] of loadedEntries) {
        (data as Record<string, Array<{ id: string }>>)[key] = rows;
      }
      return data;
    };

    if (customAdapter) {
      try {
        const data = await loadAllWithAdapter(customAdapter);
        this.adapter = customAdapter;
        this.mode = customMode;
        this.initialized = true;
        logger.info(
          'db',
          customMode === 'supabase'
            ? '[FINDLY DB] Connected to Supabase primary store.'
            : '[FINDLY DB] Connected to Google Cloud Firestore primary store.'
        );
        return { mode: customMode, data };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const label = customMode === 'supabase' ? 'Supabase' : 'Firestore';
        const warning = `[FINDLY DB WARNING] ${label} is unavailable (${reason}). Activating in-memory repository fallback; submitted data will not persist across server restarts.`;
        logger.warn('db', warning);
        this.adapter = null;
        this.mode = 'memory-fallback';
        this.initialized = true;
        return { mode: 'memory-fallback', data: emptyFactory(), warning };
      }
    }

    const cfg = getServerConfig();
    const isPublishableKey = cfg.supabaseServiceRoleKey.startsWith('sb_publishable_');
    if (cfg.supabaseUrl && !cfg.supabaseServiceRoleKey) {
      logger.warn(
        'db',
        '[FINDLY DB WARNING] SUPABASE_URL is set without SUPABASE_SERVICE_ROLE_KEY; skipping Supabase and checking Firestore.'
      );
    } else if (cfg.supabaseUrl && isPublishableKey) {
      logger.warn(
        'db',
        '[FINDLY DB WARNING] SUPABASE_SERVICE_ROLE_KEY appears to be a publishable key (sb_publishable_). Configure your server-side service_role / sb_secret key for Supabase persistence.'
      );
    }

    if (cfg.supabaseUrl && cfg.supabaseServiceRoleKey && !isPublishableKey) {
      try {
        const supaAdapter = new SupabaseAdapter({
          supabaseUrl: cfg.supabaseUrl,
          serviceRoleKey: cfg.supabaseServiceRoleKey,
        });
        const data = await loadAllWithAdapter(supaAdapter);
        this.adapter = supaAdapter;
        this.mode = 'supabase';
        this.initialized = true;
        logger.info('db', '[FINDLY DB] Connected to Supabase primary store.');
        return { mode: 'supabase', data };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        logger.warn(
          'db',
          `[FINDLY DB WARNING] Supabase is unavailable (${reason}). Checking Firestore / in-memory fallback.`
        );
      }
    }

    try {
      const adapter = new GoogleCloudFirestoreAdapter();
      const data = await loadAllWithAdapter(adapter);
      this.adapter = adapter;
      this.mode = 'firestore';
      this.initialized = true;
      logger.info('db', '[FINDLY DB] Connected to Google Cloud Firestore primary store.');
      return { mode: 'firestore', data };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const warning = `[FINDLY DB WARNING] Firestore is unavailable (${reason}). Activating in-memory repository fallback; submitted data will not persist across server restarts.`;
      logger.warn('db', warning);
      this.adapter = null;
      this.mode = 'memory-fallback';
      this.initialized = true;
      return { mode: 'memory-fallback', data: emptyFactory(), warning };
    }
  }

  public async reload<T extends Record<string, Array<{ id: string }>>>(
    emptyFactory: () => T,
    collectionKeys: Array<keyof T & string>
  ): Promise<T | null> {
    if (this.mode === 'memory-fallback' || !this.adapter) {
      return null;
    }
    const data = emptyFactory();
    if (this.adapter.loadAllCollections) {
      const grouped = await this.adapter.loadAllCollections(collectionKeys);
      for (const key of collectionKeys) {
        (data as Record<string, Array<{ id: string }>>)[key] = grouped[key] || [];
      }
      return data;
    }
    const loadedEntries = await Promise.all(
      collectionKeys.map(async (key) => {
        const rows = await this.adapter!.loadCollection(key);
        return [key, rows] as const;
      })
    );
    for (const [key, rows] of loadedEntries) {
      (data as Record<string, Array<{ id: string }>>)[key] = rows;
    }
    return data;
  }

  public async persistDiff<T extends Record<string, Array<{ id: string }>>>(
    beforeMap: Map<string, Map<string, string>>,
    afterDb: T,
    collectionKeys: Array<keyof T & string>
  ): Promise<void> {
    if (this.mode === 'memory-fallback' || !this.adapter) {
      return;
    }

    const ops: Array<
      | { type: 'set'; collectionName: string; id: string; data: Record<string, unknown> }
      | { type: 'delete'; collectionName: string; id: string }
    > = [];

    for (const key of collectionKeys) {
      const prevDocs = beforeMap.get(key) || new Map<string, string>();
      const nextList = afterDb[key] || [];
      const nextIds = new Set<string>();

      for (const item of nextList) {
        if (!item || typeof item.id !== 'string') continue;
        nextIds.add(item.id);
        const serialized = JSON.stringify(item);
        if (prevDocs.get(item.id) !== serialized) {
          ops.push({
            type: 'set',
            collectionName: key,
            id: item.id,
            data: stripUndefined(item as unknown as Record<string, unknown>),
          });
        }
      }

      for (const prevId of prevDocs.keys()) {
        if (!nextIds.has(prevId)) {
          ops.push({
            type: 'delete',
            collectionName: key,
            id: prevId,
          });
        }
      }
    }

    if (ops.length === 0) return;

    try {
      await this.adapter.commitChanges(ops);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const label = this.mode === 'supabase' ? 'Supabase' : 'Firestore';
      logger.warn(
        'db',
        `[FINDLY DB WARNING] ${label} write failed (${reason}). Falling back to in-memory repository for this process.`
      );
      this.mode = 'memory-fallback';
      this.adapter = null;
    }
  }
}
