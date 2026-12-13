import NetInfo, { NetInfoSubscription } from '@react-native-community/netinfo';
import { Pet, PetProps } from '../../domain/entities/Pet';
import { Dropping, DroppingProps } from '../../domain/entities/Dropping';
import { Walk, WalkProps } from '../../domain/entities/Walk';
import { WeightEntry, WeightEntryProps } from '../../domain/entities/WeightEntry';
import { IPetRepository } from '../../domain/ports/IPetRepository';
import { IDroppingRepository } from '../../domain/ports/IDroppingRepository';
import { IWalkRepository } from '../../domain/ports/IWalkRepository';
import { IWeightRepository } from '../../domain/ports/IWeightRepository';
import { QueuedOperation, SyncQueue } from './SyncQueue';

interface RemoteRepositories {
  pet?: IPetRepository;
  dropping?: IDroppingRepository;
  walk?: IWalkRepository;
  weight?: IWeightRepository;
}

/**
 * Orquesta la sincronización en segundo plano: escucha la conectividad del
 * dispositivo y, al recuperar la red, reintenta lo que haya quedado
 * pendiente en la `SyncQueue`. También expone `syncNow()` para forzarlo
 * manualmente (p.ej. al reabrir la app).
 */
export class SyncManager {
  private unsubscribeNetInfo: NetInfoSubscription | null = null;

  constructor(
    private syncQueue: SyncQueue,
    private remoteRepositories: RemoteRepositories,
  ) {}

  start(): void {
    if (this.unsubscribeNetInfo) return;

    this.unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        this.syncNow().catch((error) => {
          console.warn('Fallo al sincronizar tras recuperar la conexión:', error);
        });
      }
    });
  }

  stop(): void {
    this.unsubscribeNetInfo?.();
    this.unsubscribeNetInfo = null;
  }

  async syncNow(): Promise<void> {
    const ahora = Date.now();
    const pending = await this.syncQueue.list();
    const petOps = pending.filter((op) => op.entity === 'pet');
    const otrosOps = pending.filter((op) => op.entity !== 'pet');

    // Las mascotas se sincronizan siempre primero: paseos/deposiciones/pesos
    // dependen de que su mascota ya exista en la nube (clave foránea). Si no
    // se respeta este orden, un hijo puede intentar subirse antes de que su
    // mascota llegue y fallar por la restricción, aunque la mascota esté a
    // punto de subirse en la misma pasada.
    for (const op of petOps) {
      await this.intentar(op, ahora);
    }

    // Tras intentarlas, las que SIGAN en cola son mascotas que no se
    // pudieron subir todavía: sus hijos esperan a la siguiente vuelta en vez
    // de intentarlo igualmente y fallar por la FK (evita el aviso repetido
    // "droppings_pet_id_fkey" mientras la mascota sigue sin sincronizar).
    const mascotasPendientes = new Set(
      (await this.syncQueue.listByEntity('pet')).map((op) => op.entityId),
    );

    for (const op of otrosOps) {
      const esperaMascota = this.mascotasRequeridasPor(op).some((id) => mascotasPendientes.has(id));
      if (esperaMascota) continue;
      await this.intentar(op, ahora);
    }
  }

  /** IDs de mascota de las que depende `op` (clave foránea en Supabase). */
  private mascotasRequeridasPor(op: QueuedOperation): string[] {
    if (op.entity === 'dropping' || op.entity === 'weight') {
      const petId = (op.payload as { petId?: string }).petId;
      return petId ? [petId] : [];
    }
    if (op.entity === 'walk') {
      return (op.payload as { petIds?: string[] }).petIds ?? [];
    }
    return [];
  }

  /**
   * Intenta `op` si ya le tocaba (ver `nextAttemptAt`/backoff en SyncQueue);
   * si falla, registra el fallo para que el próximo intento espere más.
   */
  private async intentar(op: QueuedOperation, ahora: number): Promise<void> {
    if (new Date(op.nextAttemptAt!).getTime() > ahora) return;

    try {
      const handled = await this.processOperation(op);
      if (handled) {
        await this.syncQueue.remove(op.entity, op.entityId);
      }
    } catch (error) {
      await this.syncQueue.markAttemptFailed(op.entity, op.entityId);
      console.warn(
        `No se pudo sincronizar ${op.entity}:${op.entityId} (intento ${op.attempts! + 1}), se reintentará más tarde:`,
        error,
      );
    }
  }

  /**
   * Devuelve `true` si la operación se procesó (y por tanto puede salir de
   * la cola). Nota: `op.payload` viene de un ciclo JSON.stringify/parse por
   * el paso por AsyncStorage, así que campos como `timestamp`/`startTime`
   * llegan como strings ISO, no como `Date`, y `route`/`location` como
   * objetos planos, no como `Location`. Los tres adaptadores Supabase*
   * solo leen propiedades (nunca llaman a métodos de esas clases), así que
   * reconstruir la entidad con el constructor es seguro tal cual.
   */
  private async processOperation(op: QueuedOperation): Promise<boolean> {
    if (op.entity === 'pet' && this.remoteRepositories.pet) {
      if (op.type === 'upsert') {
        await this.remoteRepositories.pet.save(new Pet(op.payload as PetProps));
      } else if (op.type === 'delete') {
        await this.remoteRepositories.pet.delete(
          (op.payload as { id: string }).id,
        );
      }
      return true;
    }

    if (op.entity === 'dropping' && this.remoteRepositories.dropping) {
      if (op.type === 'upsert') {
        await this.remoteRepositories.dropping.save(
          new Dropping(op.payload as DroppingProps),
        );
      }
      return true;
    }

    if (op.entity === 'walk' && this.remoteRepositories.walk) {
      if (op.type === 'upsert') {
        await this.remoteRepositories.walk.save(new Walk(op.payload as WalkProps));
      }
      return true;
    }

    if (op.entity === 'weight' && this.remoteRepositories.weight) {
      if (op.type === 'upsert') {
        await this.remoteRepositories.weight.save(
          new WeightEntry(op.payload as WeightEntryProps),
        );
      }
      return true;
    }

    // Entidad todavía no migrada a sync, o repositorio remoto no inyectado
    // (p.ej. Supabase no configurado): la dejamos en cola.
    return false;
  }
}
