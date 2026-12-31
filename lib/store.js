// The bill register: ONE gzipped JSON file in a private Vercel Blob store.
// One file (rather than one per month) is deliberate: each save is a single conditional write,
// which is what lets the server guarantee that a bill number is not used twice.
//
//   register.json.gz            { bills: [...], backedUp: 'YYYY-MM-DD' }
//   backups/day-DD.json.gz      the register as it was before that day's first change (rolls every month)
//   backups/YYYY-MM.json.gz     the same, before that month's first change (kept)
//   register.json               the old uncompressed file: read once to migrate, never written again
//
// Preview deployments work on their own copy under preview/, so testing never touches live bills.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const FILE = 'register.json.gz';
const OLD_FILE = 'register.json';
const TRIES = 8;

function blobBackend() {
  const { get, put } = require('@vercel/blob');
  return {
    async read(name) {
      const r = await get(name, { access: 'private', useCache: false });
      if (!r) return null;
      if (r.statusCode !== 200) throw new Error(`storage read failed (${r.statusCode})`);
      return { buf: Buffer.from(await new Response(r.stream).arrayBuffer()), etag: r.blob.etag };
    },
    // etag: overwrite only that version · null: only create · undefined: always write
    async write(name, buf, etag) {
      const o = { access: 'private', contentType: 'application/gzip', addRandomSuffix: false, allowOverwrite: etag !== null };
      if (etag) o.ifMatch = etag;
      await put(name, buf, o);
    },
  };
}

function fileBackend(dir) { // local testing only
  const at = (name) => path.join(dir, name);
  const tag = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
  const read = async (name) => {
    if (!fs.existsSync(at(name))) return null;
    const buf = fs.readFileSync(at(name));
    return { buf, etag: tag(buf) };
  };
  return {
    read,
    async write(name, buf, etag) {
      const now = await read(name);
      if (etag !== undefined && (now ? now.etag : null) !== etag) throw new Error('precondition failed');
      fs.mkdirSync(path.dirname(at(name)), { recursive: true });
      fs.writeFileSync(at(name), buf);
    },
  };
}

const defaultBackend = () => (process.env.BILLS_BACKEND === 'file'
  ? fileBackend(process.env.BILLS_DIR || '/tmp/firefly-bills')
  : blobBackend());

const pack = (data) => zlib.gzipSync(JSON.stringify(data));
const unpack = (buf) => JSON.parse((buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf).toString('utf8'));
const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10); // date in India

function createStore(backend = defaultBackend(), prefix = process.env.VERCEL_ENV === 'preview' ? 'preview/' : '') {
  async function load() {
    const own = await backend.read(prefix + FILE);
    if (own) return { data: unpack(own.buf), etag: own.etag };
    const names = prefix ? [FILE, OLD_FILE] : [OLD_FILE]; // first run: start from what exists
    for (const name of names) {
      const r = await backend.read(name);
      if (r) return { data: unpack(r.buf), etag: null };
    }
    return { data: { bills: [] }, etag: null };
  }

  async function backUp(data, day) {
    const buf = pack({ bills: data.bills });
    await backend.write(`${prefix}backups/day-${day.slice(8)}.json.gz`, buf);
    if (String(data.backedUp || '').slice(0, 7) !== day.slice(0, 7)) {
      await backend.write(`${prefix}backups/${day.slice(0, 7)}.json.gz`, buf);
    }
  }

  // change(bills) edits the array in place and returns { changed, result }.
  // It runs again on fresh data whenever another device wrote first.
  async function update(change) {
    for (let i = 0; i < TRIES; i++) {
      const { data, etag } = await load();
      const bills = data.bills || [];
      const before = JSON.stringify(bills);
      const { changed, result } = change(bills);
      if (!changed) return result;
      let backedUp = data.backedUp;
      const day = today();
      if (backedUp !== day) {
        try {
          const old = JSON.parse(before);
          if (old.length) await backUp({ bills: old, backedUp }, day);
          backedUp = day;
        } catch (e) { console.error('backup failed, will retry on the next save:', e && e.message); }
      }
      try {
        await backend.write(prefix + FILE, pack({ bills, backedUp }), etag);
        return result;
      } catch (e) {
        const now = await backend.read(prefix + FILE);
        if ((now ? now.etag : null) === etag) throw e; // nobody else wrote: a real storage error
        await new Promise((ok) => setTimeout(ok, 30 + Math.random() * 120 * (i + 1)));
      }
    }
    const err = new Error('busy, try again');
    err.status = 409;
    throw err;
  }

  return { all: async () => (await load()).data.bills || [], update };
}
module.exports = { createStore, fileBackend, pack, unpack };
