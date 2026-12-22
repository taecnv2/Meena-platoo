#!/usr/bin/env node
/**
 * Drops the stockMovements indexes the schema no longer declares. Each is covered by a longer
 * index that starts with the same field, so they only slow down writes. Mongoose creates new
 * indexes by itself when the API starts, but never removes old ones.
 *
 * Usage (from apps/api):
 *   node scripts/drop-redundant-indexes.mjs --db test            # only shows what it would drop
 *   node scripts/drop-redundant-indexes.mjs --db test --apply
 *
 * Run it after the new version of the API has started once. The cluster URI comes from
 * MONGODB_URI (environment, else apps/api/.env); any database name in it is ignored.
 */
import { MongoClient } from 'mongodb';
import { readFileSync } from 'node:fs';

const COLLECTION = 'stockMovements';
/** Index to drop -> the one that must already exist to take over its reads. */
const COVERED_BY = {
  ingredientId_1: 'ingredientId_1_createdAt_-1',
  zoneId_1: 'zoneId_1_createdAt_-1',
  movementType_1: 'movementType_1_createdAt_-1',
  supplierId_1: 'supplierId_1_createdAt_-1',
};

function loadUri() {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  const line = readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n')
    .find((l) => l.startsWith('MONGODB_URI='));
  if (!line) throw new Error('ไม่พบ MONGODB_URI (environment หรือ apps/api/.env)');
  return line.slice('MONGODB_URI='.length).trim().replace(/^["']|["']$/g, '');
}

const dbName = process.argv[process.argv.indexOf('--db') + 1];
if (!process.argv.includes('--db') || !dbName) {
  console.error('ต้องระบุ --db <ชื่อ database>');
  process.exit(1);
}
const apply = process.argv.includes('--apply');
const client = new MongoClient(loadUri());
try {
  await client.connect();
  const collection = client.db(dbName).collection(COLLECTION);
  const existing = new Set((await collection.indexes()).map((index) => index.name));
  for (const [name, cover] of Object.entries(COVERED_BY)) {
    if (!existing.has(name)) {
      console.log(`${name}: ไม่มีแล้ว`);
    } else if (!existing.has(cover)) {
      console.log(`${name}: เก็บไว้ เพราะยังไม่มี ${cover}`);
    } else if (apply) {
      await collection.dropIndex(name);
      console.log(`${name}: ลบแล้ว (ใช้ ${cover} แทน)`);
    } else {
      console.log(`${name}: จะลบ (ใช้ ${cover} แทน)`);
    }
  }
  if (!apply) console.log('ยังไม่ได้ลบอะไร ใส่ --apply เพื่อลบจริง');
} finally {
  await client.close();
}
