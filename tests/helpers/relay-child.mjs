// El relé en su propio proceso, para medir su memoria (RSS) de verdad en la prueba de carga. Lo
// arranca tests/relay-load.test.mjs con fork() y le habla por IPC. La política de destinos acepta
// solo el servicio push FALSO local que se le indica (RELAY_TEST_PUSH): esto no es el arranque de
// producción (ese es relay/server.mjs, que no admite nada parecido por variables de entorno).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRelay } from '../../relay/server.mjs';
import { genVapid } from '../../relay/push.mjs';
import { genSeal } from '../../relay/seal.mjs';

const cfg = JSON.parse(process.env.RELAY_TEST_CFG || '{}');
const pushBase = process.env.RELAY_TEST_PUSH;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-relay-load-'));
const sealKey = genSeal();
const relay = createRelay({ stateDir: dir, vapid: genVapid(), seal: [sealKey], tagKey: crypto.randomBytes(32), auto: false, lookup: null, ...cfg,
  endpointCheck: u => (typeof u === 'string' && u.startsWith(pushBase + '/p/') && u.length < 200 ? u : null) });
const addr = await relay.listen(0, '127.0.0.1');
const mem = () => { const m = process.memoryUsage(); return { rss: m.rss, heap: m.heapUsed, ext: m.external }; };
process.on('message', async ({ id, cmd }) => {
  let out = null;
  const t0 = process.hrtime.bigint();
  if (cmd === 'poll') out = await relay.poll();
  else if (cmd === 'flush') out = await relay.flush();
  else if (cmd === 'save') out = await relay.save();
  else if (cmd === 'gc') { global.gc?.(); out = true; }
  else if (cmd === 'stats') out = relay.stats();
  else if (cmd === 'quit') { await relay.close(); fs.rmSync(dir, { recursive: true, force: true }); process.send({ id, out: true }); process.exit(0); }
  process.send({ id, out, ms: Number(process.hrtime.bigint() - t0) / 1e6, mem: mem() });
});
process.send({ ready: true, port: addr.port, mem: mem(), seal: sealKey.pub, vapid: relay.publicKey });
