import { createServer } from "node:http";
import { verify, createPublicKey } from "node:crypto";
const repo = "linhengchang/CodexQueue",
  issuer = "https://token.actions.githubusercontent.com";
let keys = [],
  expires = 0,
  active = false;
const seen = new Map();
async function authenticate(token) {
  const [header, payload, signature, ...tail] = token.split(".");
  if (!signature || tail.length) throw Error();
  const parse = (s) => JSON.parse(Buffer.from(s, "base64url"));
  const h = parse(header);
  if (h.alg !== "RS256" || !h.kid) throw Error();
  if (Date.now() > expires) {
    const r = await fetch(issuer + "/.well-known/jwks", {
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw Error();
    keys = (await r.json()).keys;
    expires = Date.now() + 300000;
  }
  const jwk = keys.find((k) => k.kid === h.kid && k.kty === "RSA");
  if (
    !jwk ||
    !verify(
      "RSA-SHA256",
      Buffer.from(header + "." + payload),
      createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(signature, "base64url"),
    )
  )
    throw Error();
  const a = parse(payload),
    now = Date.now() / 1000;
  for (const [k, v] of seen) if (v < now) seen.delete(k);
  if (
    a.iss !== issuer ||
    a.aud !== "codexqueue-production" ||
    a.repository !== repo ||
    String(a.repository_id) !== "1452445137" ||
    a.ref !== "refs/heads/main" ||
    a.event_name !== "push" ||
    a.workflow_ref !== repo + "/.github/workflows/deploy.yml@refs/heads/main" ||
    !Number.isFinite(a.exp) ||
    a.exp <= now ||
    !(a.nbf <= now + 15) ||
    !(a.iat >= now - 600) ||
    !a.jti ||
    seen.has(a.jti) ||
    !/^[0-9a-f]{40}$/.test(a.sha)
  )
    throw Error();
  seen.set(a.jti, a.exp);
  return a.sha;
}
import { writeFile, rename } from 'node:fs/promises';
const root = '/var/www/codexqueue';
createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/_deploy') return res.writeHead(404).end();
  let sha;
  try {
    sha = await authenticate(req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]);
  } catch {
    return res.writeHead(403).end('Denied');
  }
  if (active) return res.writeHead(409).end();
  active = true;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 2097152) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    const html = Buffer.concat(chunks).toString('utf8');
    if (!html.startsWith('<!doctype html>') || !html.includes('release_v1.0') || !html.includes('</html>')) return res.writeHead(400).end();
    await writeFile(root+'/index.tmp', html, {mode: 0o644});
    await rename(root+'/index.tmp',root+'/index.html');
    res.end(sha);
  } catch {
    res.writeHead(500).end();
  } finally {
    active = false;
  }
}).listen(4186, '127.0.0.1');
