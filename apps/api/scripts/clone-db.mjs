#!/usr/bin/env node
/**
 * Copy one database to another inside the same MongoDB cluster
 * (documents, collection options and indexes). The source is only read.
 *
 * Usage (from apps/api, Node >= 20.19):
 *   node scripts/clone-db.mjs --from test --to meena_prod --dry-run
 *   node scripts/clone-db.mjs --from test --to meena_prod
 *   node scripts/clone-db.mjs --from test --to meena_prod --replace   # drop target first
 *
 * Options:
 *   --from <db>        source database (required)
 *   --to <db>          target database (required)
 *   --exclude a,b      collections to skip (default: sessions — logins must not carry over)
 *   --replace          drop the target database first if it already has data
 *   --dry-run          only show what would be copied
 *
 * The cluster URI comes from MONGODB_URI (environment, else apps/api/.env).
 * Any database name in the URI is ignored; --from/--to decide.
 */
import { MongoClient } from 'mongodb';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BATCH_SIZE = 1000;

function parseArgs(argv) {
  const args = { exclude: ['sessions'], replace: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--from') args.from = argv[++i];
    else if (a === '--to') args.to = argv[++i];
    else if (a === '--exclude')
      args.exclude = (argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--replace') args.replace = true;
    else if (a === '--dry-run') args.dryRun = true;
    else throw new Error(`ไม่รู้จัก option: ${a}`);
  }
  if (!args.from || !args.to) throw new Error('ต้องระบุ --from และ --to');
  if (args.from === args.to) throw new Error('--from กับ --to ต้องเป็นคนละ database');
  return args;
}

function loadUri() {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '../.env');
  if (existsSync(envPath)) {
    const line = readFileSync(envPath, 'utf8')
      .split('\n')
      .find((l) => l.startsWith('MONGODB_URI='));
    if (line) return line.slice('MONGODB_URI='.length).trim().replace(/^["']|["']$/g, '');
  }
  throw new Error('ไม่พบ MONGODB_URI (environment หรือ apps/api/.env)');
}

async function userCollections(db) {
  const list = await db.listCollections({}, { nameOnly: false }).toArray();
  return list
    .filter((c) => c.type === 'collection' && !c.name.startsWith('system.'))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const client = new MongoClient(loadUri());
  await client.connect();
  try {
    const src = client.db(args.from);
    const dst = client.db(args.to);

    const srcCols = await userCollections(src);
    if (srcCols.length === 0) throw new Error(`database "${args.from}" ไม่มี collection`);

    const dstCols = await userCollections(dst);
    let dstDocs = 0;
    for (const c of dstCols) dstDocs += await dst.collection(c.name).estimatedDocumentCount();
    if (dstCols.length > 0) {
      console.log(`target "${args.to}" มีอยู่แล้ว: ${dstCols.length} collections, ${dstDocs} documents`);
      if (!args.replace) throw new Error('target มีข้อมูลอยู่แล้ว — ใส่ --replace ถ้าต้องการลบแล้ว copy ใหม่');
    }

    const toCopy = srcCols.filter((c) => !args.exclude.includes(c.name));
    console.log(`copy ${args.from} → ${args.to} (ข้าม: ${args.exclude.join(', ') || '-'})`);
    for (const c of toCopy) {
      const n = await src.collection(c.name).countDocuments();
      console.log(`  ${c.name.padEnd(24)} ${String(n).padStart(7)} docs`);
    }
    if (args.dryRun) {
      console.log('dry-run: ยังไม่ได้เขียนอะไร');
      return;
    }

    if (dstCols.length > 0) {
      await dst.dropDatabase();
      console.log(`ลบ "${args.to}" เดิมแล้ว`);
    }

    const report = [];
    for (const c of toCopy) {
      const { name, options = {} } = c;
      const createOpts = { ...options };
      delete createOpts.uuid;
      await dst.createCollection(name, createOpts);

      const from = src.collection(name);
      const to = dst.collection(name);
      let batch = [];
      let copied = 0;
      for await (const doc of from.find({}, { batchSize: BATCH_SIZE })) {
        batch.push(doc);
        if (batch.length >= BATCH_SIZE) {
          await to.insertMany(batch, { ordered: true });
          copied += batch.length;
          batch = [];
        }
      }
      if (batch.length) {
        await to.insertMany(batch, { ordered: true });
        copied += batch.length;
      }

      const indexes = (await from.listIndexes().toArray())
        .filter((ix) => ix.name !== '_id_')
        .map(({ v, ns, ...ix }) => ix);
      if (indexes.length) await to.createIndexes(indexes);

      const srcCount = await from.countDocuments();
      const dstCount = await to.countDocuments();
      const dstIndexes = (await to.listIndexes().toArray()).length - 1;
      report.push({ name, srcCount, dstCount, indexes: indexes.length, dstIndexes });
      console.log(`  ✓ ${name.padEnd(24)} ${copied} docs, ${indexes.length} indexes`);
    }

    const bad = report.filter((r) => r.srcCount !== r.dstCount || r.indexes !== r.dstIndexes);
    console.log(
      bad.length
        ? `⚠️ จำนวนไม่ตรง: ${bad.map((r) => `${r.name} (${r.srcCount}/${r.dstCount} docs, ${r.indexes}/${r.dstIndexes} idx)`).join(', ')}`
        : `เสร็จ: ${report.length} collections, จำนวน documents และ indexes ตรงกับต้นทางทุก collection`,
    );
    if (bad.length) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(`ผิดพลาด: ${err.message}`);
  process.exit(1);
});
