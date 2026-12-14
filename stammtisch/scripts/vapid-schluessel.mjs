/**
 * Erzeugt ein VAPID-Schlüsselpaar für Web-Push (P-256), ohne Zusatzpakete.
 * Öffentlicher Schlüssel → .env als VITE_VAPID_PUBLIC_KEY und als Edge-Function-Secret VAPID_PUBLIC_KEY.
 * Privater Schlüssel → nur als Edge-Function-Secret VAPID_PRIVATE_KEY (nie in Dateien oder ins Repository).
 *
 * Aufruf: node scripts/vapid-schluessel.mjs
 */
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = privateKey.export({ format: 'jwk' });
const publicJwk = publicKey.export({ format: 'jwk' });
const toBytes = (value) => Buffer.from(value, 'base64url');
const rawPublic = Buffer.concat([Buffer.from([4]), toBytes(publicJwk.x), toBytes(publicJwk.y)]);

process.stdout.write(`VAPID_PUBLIC_KEY=${rawPublic.toString('base64url')}\n`);
process.stdout.write(`VAPID_PRIVATE_KEY=${toBytes(jwk.d).toString('base64url')}\n`);
