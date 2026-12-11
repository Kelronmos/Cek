import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { HOSTED_APP_DOMAIN, REGIONAL_NODE_LINKS, ALL_SWI_SMS_NODES } from '../src/constants/domains.ts';
import {
  hostingerAdapter,
  buildHostingerApiHeaders,
  isValidDomainName
} from '../src/adapters/HostingerAdapter.ts';

test('Hostinger hosted app domain is cek.swi-sms.si and peer links include swi-sms.si, africa.swi-sms.si, and bw.swi-sms.si', () => {
  assert.strictEqual(HOSTED_APP_DOMAIN.hostname, 'cek.swi-sms.si');
  assert.strictEqual(HOSTED_APP_DOMAIN.url, 'https://cek.swi-sms.si');
  assert.strictEqual(HOSTED_APP_DOMAIN.isCurrentAppHost, true);

  const urls = REGIONAL_NODE_LINKS.map((n) => n.url);
  assert.strictEqual(urls.includes('https://swi-sms.si'), true);
  assert.strictEqual(urls.includes('https://africa.swi-sms.si'), true);
  assert.strictEqual(urls.includes('https://bw.swi-sms.si'), true);

  assert.deepStrictEqual(
    ALL_SWI_SMS_NODES.map((n) => n.hostname),
    ['cek.swi-sms.si', 'swi-sms.si', 'africa.swi-sms.si', 'bw.swi-sms.si']
  );
});

test('Hostinger bound public_html directory contains compiled SPA, .htaccess, robots.txt, and cek.swi-sms.si node manifest', () => {
  const root = path.resolve(process.cwd(), 'public_html');
  assert.strictEqual(fs.existsSync(path.join(root, 'index.html')), true);
  assert.strictEqual(fs.existsSync(path.join(root, '.htaccess')), true);
  assert.strictEqual(fs.existsSync(path.join(root, 'robots.txt')), true);
  assert.strictEqual(fs.existsSync(path.join(root, 'manifest.json')), true);
  assert.strictEqual(fs.existsSync(path.join(root, 'sw.js')), true);
  assert.strictEqual(fs.existsSync(path.join(root, 'hostinger-nodes.json')), true);

  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
  assert.strictEqual(indexHtml.includes('https://cek.swi-sms.si/'), true);

  const htaccess = fs.readFileSync(path.join(root, '.htaccess'), 'utf-8');
  assert.strictEqual(htaccess.includes('RewriteRule ^ index.html [L]'), true);
  assert.strictEqual(htaccess.includes('X-Hosted-Domain "cek.swi-sms.si"'), true);

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'hostinger-nodes.json'), 'utf-8'));
  assert.strictEqual(manifest.primaryDomain, 'cek.swi-sms.si');
  assert.strictEqual(manifest.primaryUrl, 'https://cek.swi-sms.si');
  const hostnames = manifest.nodes.map((n: any) => n.hostname);
  assert.deepStrictEqual(hostnames, ['cek.swi-sms.si', 'swi-sms.si', 'africa.swi-sms.si', 'bw.swi-sms.si']);
});

test('Hostinger API Adapter: validates domain names, fails closed without token, and never exposes HOSTINGER_API_TOKEN', async () => {
  assert.strictEqual(isValidDomainName('swi-sms.si'), true);
  assert.strictEqual(isValidDomainName('cek.swi-sms.si'), true);
  assert.strictEqual(isValidDomainName('../etc/passwd'), false);
  assert.strictEqual(isValidDomainName('swi-sms.si/evil'), false);

  const prev = process.env.HOSTINGER_API_TOKEN;
  const prevAlt = process.env.HOSTINGER_TOKEN;
  try {
    delete process.env.HOSTINGER_API_TOKEN;
    delete process.env.HOSTINGER_TOKEN;
    assert.strictEqual(buildHostingerApiHeaders().Authorization, undefined);

    const unconfiguredSync = await hostingerAdapter.syncHostingerAccount('swi-sms.si');
    assert.strictEqual(unconfiguredSync.tokenConfigured, false);
    assert.strictEqual(unconfiguredSync.connectionStatus, 'TOKEN_NOT_CONFIGURED');
    assert.strictEqual(unconfiguredSync.websites.length, 0);
    assert.strictEqual(unconfiguredSync.productionAuthorized, false);

    const fakeToken = 'hapi_test_secret_token_never_expose';
    process.env.HOSTINGER_API_TOKEN = fakeToken;
    const headers = buildHostingerApiHeaders();
    assert.strictEqual(headers.Authorization, `Bearer ${fakeToken}`);
    const statusWithToken = hostingerAdapter.getStatus();
    assert.strictEqual(statusWithToken.tokenConfigured, true);
    assert.strictEqual(JSON.stringify(statusWithToken).includes(fakeToken), false);
  } finally {
    if (prev === undefined) delete process.env.HOSTINGER_API_TOKEN;
    else process.env.HOSTINGER_API_TOKEN = prev;
    if (prevAlt === undefined) delete process.env.HOSTINGER_TOKEN;
    else process.env.HOSTINGER_TOKEN = prevAlt;
  }
});
