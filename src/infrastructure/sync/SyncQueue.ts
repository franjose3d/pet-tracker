import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@pet_tracker_sync_queue';

export type SyncEntity = 'pet' | 'dropping' | 'walk' | 'weight';
export type SyncOperationType = 'upsert' | 'delete';

export interface QueuedOperation<T = unknown> {
  entity: SyncEntity;
  entityId: string;
  type: SyncOperationType;
  payload: T;
  enqueuedAt: string;
  // attempts/nextAttemptAt: ver markAttemptFailed. Opcionales en el tipo
  // porque una cola guardada en AsyncStorage por una versión anterior de la
  // app no los tiene; normalizarAttempts() les da un valor por defecto al leer.
  attempts?: number;
  nextAttemptAt?: string;
}

type QueueMap = Record<string, QueuedOperation>;

const keyFor = (entity: SyncEntity, entityId: string) => `${entity}:${entityId}`;

// Espera entre reintentos: crece exponencialmente con cada fallo (5s, 10s,
// 20s...) hasta un máximo de 30 min, donde se queda. Así, cuando algo falla
// de verdad (p.ej. una columna que no existe en Supabase), los avisos se
// espacian en vez de repetirse varias veces seguidas cada vez que hay un
// cambio de red o se reabre la app.
const BACKOFF_BASE_MS = 5_000;
const BACKOFF_MAX_MS = 30 * 60_000;

const normalizarAttempts = (op: QueuedOperation): QueuedOperation => ({
  ...op,
  attempts: op.attempts ?? 0,
  nextAttemptAt: op.nextAttemptAt ?? new Date(0).toISOString(),
});

/**
 * "Outbox" local-first persistido en AsyncStorage. Cada operación se indexa
 * por `entidad:id`, así que si la misma mascota/deposición/paseo se guarda
 * varias veces antes de sincronizar, solo queda pendiente la versión más
 * reciente (no se acumulan reintentos redundantes).
 */
export class SyncQueue {
  private async readAll(): Promise<QueueMap> {
    let json: string | null;
    try {
      json = await AsyncStorage.getItem(STORAGE_KEY);
    } catch (error) {
      console.error('No se pudo leer la cola de sincronización:', error);
      return {};
    }

    if (!json) return {};

    let parsed: QueueMap;
    try {
      parsed = JSON.parse(json);
    } catch (error) {
      console.error('Cola de sincronización corrupta, se ignora:', error);
      return {};
    }

    const normalizado: QueueMap = {};
    for (const [key, op] of Object.entries(parsed)) {
      normalizado[key] = normalizarAttempts(op);
    }
    return normalizado;
  }

  private async writeAll(map: QueueMap): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (error) {
      console.error('No se pudo guardar la cola de sincronización:', error);
      throw new Error('No se pudo registrar el cambio para sincronizar más tarde.');
    }
  }

  async enqueue<T>(
    op: Omit<QueuedOperation<T>, 'enqueuedAt' | 'attempts' | 'nextAttemptAt'>,
  ): Promise<void> {
    const all = await this.readAll();
    // Un guardado nuevo del mismo registro empieza de cero: no hereda el
    // backoff de un intento fallido anterior (ver markAttemptFailed), se
    // intenta de inmediato.
    all[keyFor(op.entity, op.entityId)] = {
      ...op,
      enqueuedAt: new Date().toISOString(),
      attempts: 0,
      nextAttemptAt: new Date(0).toISOString(),
    };
    await this.writeAll(all);
  }

  async remove(entity: SyncEntity, entityId: string): Promise<void> {
    const all = await this.readAll();
    delete all[keyFor(entity, entityId)];
    await this.writeAll(all);
  }

  /**
   * Registra un intento fallido: incrementa `attempts` y aplaza
   * `nextAttemptAt` con espera exponencial (ver BACKOFF_*). No hace nada si
   * la operación ya no está en cola (se sincronizó o se quitó mientras
   * tanto) — evita "resucitar" una entrada ya resuelta.
   */
  async markAttemptFailed(entity: SyncEntity, entityId: string): Promise<void> {
    const all = await this.readAll();
    const key = keyFor(entity, entityId);
    const op = all[key];
    if (op == null) return;

    const attempts = op.attempts! + 1;
    const esperaMs = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (attempts - 1));
    all[key] = {
      ...op,
      attempts,
      nextAttemptAt: new Date(Date.now() + esperaMs).toISOString(),
    };
    await this.writeAll(all);
  }

  async list(): Promise<QueuedOperation[]> {
    const all = await this.readAll();
    return Object.values(all);
  }

  async listByEntity(entity: SyncEntity): Promise<QueuedOperation[]> {
    return (await this.list()).filter((op) => op.entity === entity);
  }

  async clear(): Promise<void> {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.error('No se pudo limpiar la cola de sincronización:', error);
    }
  }
}
