// Generates a VAPID key pair for browser push (Phase 9). Run once and put the output in the
// environment of every API and worker process:  node apps/api/scripts/generate-vapid-keys.mjs
import { createECDH } from 'node:crypto';

const ecdh = createECDH('prime256v1');
ecdh.generateKeys();
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString('base64url')}`);
console.log(`VAPID_PRIVATE_KEY=${ecdh.getPrivateKey().toString('base64url')}`);
