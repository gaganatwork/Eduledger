/**
 * Sync queue helpers — uses the same shared SQLite connection as db.js
 * to avoid opening multiple database handles and potential WAL conflicts.
 */
import { getDB } from './db';

/**
 * Enqueue a sync operation, replacing any existing entry for the same
 * operation + entity so we never have stale duplicates.
 */
export const enqueueSync = async (operation, entityType, entityId, payload) => {
  try {
    const db = await getDB();
    // Remove any prior queued entry for this exact operation + entity
    await db.runAsync(
      `DELETE FROM sync_queue WHERE operation=? AND entity_type=? AND entity_id=?`,
      [operation, entityType, String(entityId)]
    );
    await db.runAsync(
      `INSERT INTO sync_queue (operation, entity_type, entity_id, payload) VALUES (?,?,?,?)`,
      [operation, entityType, String(entityId), JSON.stringify(payload)]
    );
  } catch (err) {
    console.log('enqueueSync error:', err.message);
  }
};

export const dequeueSync = async (id) => {
  try {
    const db = await getDB();
    await db.runAsync(`DELETE FROM sync_queue WHERE id=?`, [id]);
  } catch (err) {
    console.log('dequeueSync error:', err.message);
  }
};

export const getPendingCount = async () => {
  try {
    const db = await getDB();
    const row = await db.getFirstAsync(`SELECT COUNT(*) as count FROM sync_queue`);
    return row?.count ?? 0;
  } catch (err) {
    console.log('getPendingCount error:', err.message);
    return 0;
  }
};

export const getPendingQueue = async () => {
  try {
    const db = await getDB();
    return db.getAllAsync(`SELECT * FROM sync_queue ORDER BY created_at ASC`);
  } catch (err) {
    console.log('getPendingQueue error:', err.message);
    return [];
  }
};
