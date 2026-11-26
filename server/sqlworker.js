// Runs one read-only query off the main thread so a slow analyst query can never freeze the dashboard.
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

try {
  const db = new DatabaseSync(workerData.dbPath, { readOnly: true });
  const rows = db.prepare(`SELECT * FROM (${workerData.query}) LIMIT 201`).all();
  parentPort.postMessage({ rows });
} catch (e) {
  parentPort.postMessage({ error: e.message });
}
