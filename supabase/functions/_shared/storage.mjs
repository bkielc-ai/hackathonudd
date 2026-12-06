import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function completeState(state) {
  return {users: [], posts: [], saved: {}, collabs: [], messages: [], notifications: [], scenarios: [], sessions: {}, ...state};
}

async function runWrite(state, handle, save) {
  let dirty = false;
  const result = await handle(state, change => {
    const value = change(state);
    dirty = true;
    return value;
  });
  if (dirty) await save(state);
  return result;
}

export function localStorage(database) {
  let data;
  try {
    data = JSON.parse(readFileSync(database, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let state = Promise.resolve(completeState(data));

  return (write, handle) => {
    if (!write) return state.then(snapshot => handle(snapshot));
    const previous = state;
    let saved;
    const result = previous.then(snapshot => runWrite(structuredClone(snapshot), handle, async draft => {
      await fs.mkdir(path.dirname(database), {recursive: true});
      await fs.writeFile(database + '.tmp', JSON.stringify(draft), {mode: 0o600});
      await fs.rename(database + '.tmp', database);
      saved = draft;
    }));
    state = result.then(() => saved ?? previous, () => previous);
    return result;
  };
}

const selectState = 'SELECT data FROM community_match.app_state WHERE id = 1';

export function databaseConnectionString(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('CM_DATABASE_URL debe ser una URL válida de PostgreSQL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('CM_DATABASE_URL debe ser una URL válida de PostgreSQL.');
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && !url.searchParams.has('sslmode')) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.href;
}

export function postgresStorage(pool) {
  pool.on('error', error => console.error('Error de conexión a PostgreSQL:', error.code || error.name));

  async function readState(client, lock = false) {
    const {rows} = await client.query(lock ? selectState + ' FOR UPDATE' : selectState);
    if (!rows[0]) throw new Error('Ejecuta la migración de Community Match en PostgreSQL.');
    return completeState(rows[0].data);
  }

  return async (write, handle) => {
    if (!write) return handle(await readState(pool));
    const client = await pool.connect();
    let releaseError;
    try {
      await client.query('BEGIN');
      const state = await readState(client, true);
      const result = await runWrite(state, handle, data => client.query(
        'UPDATE community_match.app_state SET data = $1::jsonb WHERE id = 1', [JSON.stringify(data)]
      ));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError = rollbackError;
      }
      throw error;
    } finally {
      client.release(releaseError);
    }
  };
}
