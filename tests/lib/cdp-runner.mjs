import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function startStaticServer(rootDir) {
  const absRoot = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const rel = pathname.replace(/^\/+/, '');
      let filePath = path.resolve(absRoot, rel);

      if (filePath !== absRoot && !filePath.startsWith(absRoot + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }

      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = fs.readFileSync(filePath);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': data.length,
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve({
        baseUrl,
        port: addr.port,
        rootDir: absRoot,
        async close() {
          server.closeAllConnections?.();
          await new Promise((res) => server.close(() => res()));
        },
      });
    });
  });
}

function findChromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
      : null,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Headless Chrome/Edge binary not found. Set CHROME_PATH env var.');
}

async function waitForWsUrl(profileDir, stderrRef, child) {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) {
      throw new Error(`Chrome exited early with code ${child.exitCode}: ${stderrRef.text}`);
    }
    if (fs.existsSync(portFile)) {
      const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      if (lines.length >= 2 && lines[0] && lines[1]) {
        return `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`;
      }
    }
    const match = stderrRef.text.match(/DevTools listening on (ws:\/\/[^\s\r\n]+)/);
    if (match) return match[1];
    await sleep(50);
  }
  throw new Error(`Timed out waiting for Chrome DevToolsActivePort. Stderr: ${stderrRef.text}`);
}

export async function launchChrome() {
  const chromePath = findChromePath();
  const profileDir = path.join(os.tmpdir(), `alianz-e2e-${crypto.randomUUID()}`);
  fs.mkdirSync(profileDir, { recursive: true });

  const args = [
    '--headless=new',
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--mute-audio',
    '--disable-gpu',
    '--window-size=1440,900',
    'about:blank',
  ];

  const child = spawn(chromePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  const stderrRef = { text: '' };
  child.stderr.on('data', (chunk) => {
    stderrRef.text += chunk.toString('utf8');
  });

  const exitedPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });

  let closed = false;
  const forceCleanup = () => {
    if (closed) return;
    closed = true;
    try {
      if (child.exitCode === null && child.signalCode === null) {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      }
    } catch {
      // ignore if already exited
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // best effort sync cleanup
    }
  };

  const onSigInt = () => {
    forceCleanup();
    process.exit(130);
  };
  const onSigTerm = () => {
    forceCleanup();
    process.exit(143);
  };
  process.once('SIGINT', onSigInt);
  process.once('SIGTERM', onSigTerm);

  let ws;
  try {
    const wsUrl = await waitForWsUrl(profileDir, stderrRef, child);
    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('WebSocket connect timeout')), 10000);
      ws.addEventListener('open', () => {
        clearTimeout(t);
        resolve();
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(t);
        reject(new Error(`WebSocket error: ${err?.message || 'unknown'}`));
      });
    });
  } catch (err) {
    forceCleanup();
    process.off('SIGINT', onSigInt);
    process.off('SIGTERM', onSigTerm);
    throw err;
  }

  let nextId = 1;
  const pending = new Map();
  const sessionListeners = new Map();

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) {
        reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
      } else {
        resolve(msg.result || {});
      }
      return;
    }
    if (msg.method) {
      const key = msg.sessionId || '__root__';
      const listeners = sessionListeners.get(key);
      if (listeners) {
        for (const fn of listeners) fn(msg.method, msg.params || {});
      }
    }
  });

  ws.addEventListener('close', () => {
    for (const [id, item] of pending.entries()) {
      clearTimeout(item.timer);
      item.reject(new Error('CDP WebSocket closed'));
      pending.delete(id);
    }
  });

  const send = (method, params = {}, sessionId = undefined, timeoutMs = 15000) => {
    if (ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open when calling ${method}`));
    }
    const id = nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout (${timeoutMs}ms) calling ${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify(payload));
    });
  };

  const addListener = (sessionId, fn) => {
    const key = sessionId || '__root__';
    if (!sessionListeners.has(key)) sessionListeners.set(key, new Set());
    sessionListeners.get(key).add(fn);
    return () => sessionListeners.get(key)?.delete(fn);
  };

  const browser = {
    profileDir,
    async newPage() {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });

      const logs = {
        localHttpErrors: [],
        faviconErrors: [],
        externalErrors: [],
        consoleErrors: [],
        pageErrors: [],
        requests: new Map(),
      };

      const loadWaiters = new Set();
      const unlisten = addListener(sessionId, (method, params) => {
        if (method === 'Page.loadEventFired') {
          for (const w of Array.from(loadWaiters)) {
            loadWaiters.delete(w);
            w();
          }
        } else if (method === 'Runtime.consoleAPICalled') {
          if (params.type === 'error') {
            const text = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').trim();
            logs.consoleErrors.push(text || 'console.error');
          }
        } else if (method === 'Runtime.exceptionThrown') {
          const ex = params.exceptionDetails || {};
          const msg = ex.exception?.description || ex.text || 'Uncaught exception';
          logs.pageErrors.push(msg);
        } else if (method === 'Network.requestWillBeSent') {
          logs.requests.set(params.requestId, {
            url: params.request?.url || '',
            type: params.type || 'Other',
            status: null,
            encodedDataLength: 0,
            mimeType: '',
          });
        } else if (method === 'Network.responseReceived') {
          const url = params.response?.url || '';
          const status = params.response?.status ?? 0;
          const rec = logs.requests.get(params.requestId) || { url, type: params.type || 'Other', encodedDataLength: 0 };
          rec.status = status;
          rec.mimeType = params.response?.mimeType || '';
          rec.type = params.type || rec.type;
          logs.requests.set(params.requestId, rec);

          if (status >= 400) {
            const isLocal = url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost');
            if (isLocal) {
              if (/\/favicon\.ico(\?.*)?$/i.test(url)) {
                logs.faviconErrors.push({ url, status });
              } else {
                logs.localHttpErrors.push({ url, status });
              }
            } else if (url.startsWith('http')) {
              logs.externalErrors.push({ url, status });
            }
          }
        } else if (method === 'Network.loadingFinished') {
          const rec = logs.requests.get(params.requestId);
          if (rec) rec.encodedDataLength = params.encodedDataLength || 0;
        } else if (method === 'Network.loadingFailed') {
          if (params.canceled) return;
          const rec = logs.requests.get(params.requestId);
          const url = rec?.url || '';
          const reason = params.errorText || 'loadingFailed';
          const isLocal = url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost');
          if (isLocal) {
            if (/\/favicon\.ico(\?.*)?$/i.test(url)) {
              logs.faviconErrors.push({ url, reason });
            } else {
              logs.localHttpErrors.push({ url, reason });
            }
          } else if (url.startsWith('http')) {
            logs.externalErrors.push({ url, reason });
          }
        }
      });

      const pSend = (method, params = {}, timeoutMs = 15000) => send(method, params, sessionId, timeoutMs);
      await pSend('Page.enable');
      await pSend('Runtime.enable');
      await pSend('Network.enable');

      const waitForLoadEvent = (timeoutMs = 10000) => {
        let timer;
        let fn;
        const promise = new Promise((resolve, reject) => {
          let done = false;
          fn = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve();
          };
          timer = setTimeout(() => {
            loadWaiters.delete(fn);
            reject(new Error(`Timed out waiting for Page.loadEventFired (${timeoutMs}ms)`));
          }, timeoutMs);
          loadWaiters.add(fn);
        });
        const cancel = () => {
          clearTimeout(timer);
          loadWaiters.delete(fn);
        };
        // Prevent unhandled rejection if caller cancels or throws before awaiting promise
        promise.catch(() => {});
        return { promise, cancel };
      };

      const page = {
        targetId,
        sessionId,
        logs,
        resetLogs() {
          logs.localHttpErrors.length = 0;
          logs.faviconErrors.length = 0;
          logs.externalErrors.length = 0;
          logs.consoleErrors.length = 0;
          logs.pageErrors.length = 0;
          logs.requests.clear();
        },
        async setViewport(width, height) {
          await pSend('Emulation.setDeviceMetricsOverride', {
            width,
            height,
            deviceScaleFactor: 1,
            mobile: width < 600,
          });
        },
        async setReducedMotion(enabled) {
          await pSend('Emulation.setEmulatedMedia', {
            media: '',
            features: [
              {
                name: 'prefers-reduced-motion',
                value: enabled ? 'reduce' : 'no-preference',
              },
            ],
          });
        },
        async setScriptExecutionDisabled(disabled) {
          await pSend('Emulation.setScriptExecutionDisabled', { value: disabled });
        },
        async setCPUThrottling(rate) {
          await pSend('Emulation.setCPUThrottlingRate', { rate });
        },
        async setCacheDisabled(disabled) {
          await pSend('Network.setCacheDisabled', { cacheDisabled: disabled });
        },
        async eval(fnOrExpr, ...args) {
          const expression =
            typeof fnOrExpr === 'function'
              ? `(${fnOrExpr.toString()})(...${JSON.stringify(args)})`
              : String(fnOrExpr);
          const res = await pSend('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          if (res.exceptionDetails) {
            const desc =
              res.exceptionDetails.exception?.description ||
              res.exceptionDetails.text ||
              'Evaluation error';
            throw new Error(`Page eval exception: ${desc}`);
          }
          return res.result?.value;
        },
        async waitReady(settleMs = 80) {
          try {
            await page.eval(
              () =>
                Promise.race([
                  document.fonts ? document.fonts.ready : Promise.resolve(),
                  new Promise((r) => setTimeout(r, 3000)),
                ]),
            );
          } catch {
            // ignore if script execution is disabled
          }
          if (settleMs > 0) await sleep(settleMs);
        },
        async goto(url, opts = {}) {
          if (opts.width && opts.height) {
            await page.setViewport(opts.width, opts.height);
          }
          if (typeof opts.reducedMotion === 'boolean') {
            await page.setReducedMotion(opts.reducedMotion);
          }
          if (typeof opts.disableCache === 'boolean') {
            await page.setCacheDisabled(opts.disableCache);
          }
          if (opts.resetLogs !== false) {
            page.resetLogs();
          }
          const load = waitForLoadEvent(opts.timeoutMs || 10000);
          try {
            const nav = await pSend('Page.navigate', { url });
            if (nav.errorText) {
              throw new Error(`Navigation error (${url}): ${nav.errorText}`);
            }
            await load.promise;
          } catch (err) {
            load.cancel();
            throw err;
          }
          await page.waitReady(opts.settleMs ?? 80);
        },
        async click(selector) {
          const ok = await page.eval((sel) => {
            const el = document.querySelector(sel);
            if (!el) return false;
            el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
            el.click();
            return true;
          }, selector);
          if (!ok) throw new Error(`Element not found for click: ${selector}`);
          await sleep(40);
        },
        async clickAndWaitNav(selector, timeoutMs = 8000) {
          const load = waitForLoadEvent(timeoutMs);
          try {
            await page.click(selector);
            await load.promise;
          } catch (err) {
            load.cancel();
            throw err;
          }
          await page.waitReady(80);
        },
        async waitForNavigation(actionFn, timeoutMs = 8000) {
          const load = waitForLoadEvent(timeoutMs);
          try {
            await actionFn();
            await load.promise;
          } catch (err) {
            load.cancel();
            throw err;
          }
          await page.waitReady(80);
        },
        async hover(selector) {
          const pos = await page.eval((sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }, selector);
          if (!pos) throw new Error(`Element not found for hover: ${selector}`);
          await pSend('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y });
          await sleep(220);
        },
        async moveMouse(x, y) {
          await pSend('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
          await sleep(40);
        },
        async mouseClickAt(x, y) {
          await pSend('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x,
            y,
            button: 'left',
            clickCount: 1,
          });
          await pSend('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x,
            y,
            button: 'left',
            clickCount: 1,
          });
          await sleep(60);
        },
        async pressKey(key, code, windowsVirtualKeyCode, modifiers = 0) {
          const extra = key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {};
          const mod = modifiers ? { modifiers } : {};
          await pSend('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key,
            code,
            windowsVirtualKeyCode,
            nativeVirtualKeyCode: windowsVirtualKeyCode,
            ...mod,
            ...extra,
          });
          await pSend('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key,
            code,
            windowsVirtualKeyCode,
            nativeVirtualKeyCode: windowsVirtualKeyCode,
            ...mod,
            ...extra,
          });
          await sleep(40);
        },
        async typeText(text) {
          await pSend('Input.insertText', { text });
          await sleep(30);
        },
        async getUrl() {
          return page.eval(() => window.location.href);
        },
        async getNavigationMetrics() {
          return page.eval(
            () =>
              new Promise((resolve) => {
                const nav = performance.getEntriesByType('navigation')[0];
                let cls = 0;
                try {
                  const po = new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) {
                      if (!entry.hadRecentInput) cls += entry.value;
                    }
                  });
                  po.observe({ type: 'layout-shift', buffered: true });
                  setTimeout(() => {
                    po.disconnect();
                    resolve({
                      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd - nav.startTime) : 0,
                      loadMs: nav ? Math.round(nav.loadEventEnd - nav.startTime) : 0,
                      transferSize: nav ? nav.transferSize : 0,
                      cls,
                    });
                  }, 60);
                } catch {
                  resolve({
                    domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd - nav.startTime) : 0,
                    loadMs: nav ? Math.round(nav.loadEventEnd - nav.startTime) : 0,
                    transferSize: nav ? nav.transferSize : 0,
                    cls: 0,
                  });
                }
              }),
          );
        },
        getTransferBreakdown() {
          let totalBytes = 0;
          let cssBytes = 0;
          let jsBytes = 0;
          let imageBytes = 0;
          let maxImageBytes = 0;
          let fontBytes = 0;

          for (const rec of logs.requests.values()) {
            const bytes = rec.encodedDataLength || 0;
            totalBytes += bytes;
            if (rec.type === 'Stylesheet') cssBytes += bytes;
            else if (rec.type === 'Script') jsBytes += bytes;
            else if (rec.type === 'Image') {
              imageBytes += bytes;
              if (bytes > maxImageBytes) maxImageBytes = bytes;
            } else if (rec.type === 'Font') fontBytes += bytes;
          }
          return {
            totalKiB: totalBytes / 1024,
            cssKiB: cssBytes / 1024,
            jsKiB: jsBytes / 1024,
            imageKiB: imageBytes / 1024,
            maxImageKiB: maxImageBytes / 1024,
            fontKiB: fontBytes / 1024,
          };
        },
        async close() {
          unlisten();
          sessionListeners.delete(sessionId);
          try {
            await pSend('Emulation.setEmulatedMedia', {
              media: '',
              features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
            });
            await pSend('Emulation.setScriptExecutionDisabled', { value: false });
            await pSend('Emulation.setCPUThrottlingRate', { rate: 1 });
            await pSend('Network.setCacheDisabled', { cacheDisabled: false });
          } catch {
            // ignore cleanup errors if page already crashed/closed
          }
          try {
            await send('Target.closeTarget', { targetId });
          } catch {
            // ignore
          }
        },
      };
      return page;
    },

    async close() {
      if (closed) return;
      closed = true;
      process.off('SIGINT', onSigInt);
      process.off('SIGTERM', onSigTerm);

      try {
        await Promise.race([send('Browser.close'), sleep(3000)]);
      } catch {
        // ignore
      }
      try {
        ws.close();
      } catch {
        // ignore
      }

      await Promise.race([exitedPromise, sleep(3000)]);
      if (child.exitCode === null && child.signalCode === null) {
        try {
          execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } catch {
          // ignore
        }
        await Promise.race([exitedPromise, sleep(1500)]);
      }

      for (let i = 0; i < 12; i++) {
        try {
          fs.rmSync(profileDir, { recursive: true, force: true });
          if (!fs.existsSync(profileDir)) break;
        } catch {
          await sleep(200);
        }
      }
    },
  };

  return browser;
}

export async function withPage(browser, fn) {
  const page = await browser.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close();
  }
}
