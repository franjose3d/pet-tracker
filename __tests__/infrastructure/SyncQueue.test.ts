import { describe, it, expect, beforeEach } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SyncQueue } from '../../src/infrastructure/sync/SyncQueue';

describe('SyncQueue', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('encola y lista una operación pendiente', async () => {
    const queue = new SyncQueue();

    await queue.enqueue({
      entity: 'pet',
      entityId: 'pet-1',
      type: 'upsert',
      payload: { name: 'Max' },
    });

    const pending = await queue.list();
    expect(pending).toHaveLength(1);
    expect(pending[0].entityId).toBe('pet-1');
  });

  it('coalesce: encolar la misma entidad dos veces solo deja la versión más reciente', async () => {
    const queue = new SyncQueue();

    await queue.enqueue({
      entity: 'pet',
      entityId: 'pet-1',
      type: 'upsert',
      payload: { name: 'Max' },
    });
    await queue.enqueue({
      entity: 'pet',
      entityId: 'pet-1',
      type: 'upsert',
      payload: { name: 'Max (actualizado)' },
    });

    const pending = await queue.list();
    expect(pending).toHaveLength(1);
    expect((pending[0].payload as { name: string }).name).toBe('Max (actualizado)');
  });

  it('no mezcla operaciones de distintas entidades/ids', async () => {
    const queue = new SyncQueue();

    await queue.enqueue({ entity: 'pet', entityId: 'pet-A', type: 'upsert', payload: {} });
    await queue.enqueue({ entity: 'pet', entityId: 'pet-B', type: 'upsert', payload: {} });
    await queue.enqueue({ entity: 'walk', entityId: 'pet-A', type: 'upsert', payload: {} });

    expect(await queue.list()).toHaveLength(3);
    expect(await queue.listByEntity('pet')).toHaveLength(2);
  });

  it('remove() elimina solo la operación indicada', async () => {
    const queue = new SyncQueue();

    await queue.enqueue({ entity: 'pet', entityId: 'pet-A', type: 'upsert', payload: {} });
    await queue.enqueue({ entity: 'pet', entityId: 'pet-B', type: 'upsert', payload: {} });

    await queue.remove('pet', 'pet-A');

    const pending = await queue.list();
    expect(pending).toHaveLength(1);
    expect(pending[0].entityId).toBe('pet-B');
  });

  it('una operación recién encolada está lista para intentarse de inmediato', async () => {
    const queue = new SyncQueue();

    await queue.enqueue({ entity: 'pet', entityId: 'pet-1', type: 'upsert', payload: {} });

    const [op] = await queue.list();
    expect(op.attempts).toBe(0);
    expect(new Date(op.nextAttemptAt!).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('markAttemptFailed incrementa los intentos y aplaza el siguiente con espera creciente', async () => {
    const queue = new SyncQueue();
    await queue.enqueue({ entity: 'pet', entityId: 'pet-1', type: 'upsert', payload: {} });

    await queue.markAttemptFailed('pet', 'pet-1');
    const [tras1] = await queue.list();
    expect(tras1.attempts).toBe(1);
    const esperaTras1 = new Date(tras1.nextAttemptAt!).getTime() - Date.now();
    expect(esperaTras1).toBeGreaterThan(0);

    await queue.markAttemptFailed('pet', 'pet-1');
    const [tras2] = await queue.list();
    expect(tras2.attempts).toBe(2);
    const esperaTras2 = new Date(tras2.nextAttemptAt!).getTime() - Date.now();
    // La segunda espera debe ser mayor que la primera (crece exponencialmente).
    expect(esperaTras2).toBeGreaterThan(esperaTras1);
  });

  it('markAttemptFailed no hace nada si la operación ya no está en cola', async () => {
    const queue = new SyncQueue();
    // No hay enqueue previo: la operación ya se sincronizó o se quitó.
    await expect(queue.markAttemptFailed('pet', 'pet-ya-sincronizada')).resolves.toBeUndefined();
    expect(await queue.list()).toHaveLength(0);
  });

  it('un guardado nuevo del mismo registro resetea los intentos previos', async () => {
    const queue = new SyncQueue();
    await queue.enqueue({ entity: 'pet', entityId: 'pet-1', type: 'upsert', payload: { v: 1 } });
    await queue.markAttemptFailed('pet', 'pet-1');
    await queue.markAttemptFailed('pet', 'pet-1');

    await queue.enqueue({ entity: 'pet', entityId: 'pet-1', type: 'upsert', payload: { v: 2 } });

    const [op] = await queue.list();
    expect(op.attempts).toBe(0);
    expect(new Date(op.nextAttemptAt!).getTime()).toBeLessThanOrEqual(Date.now());
  });
});
