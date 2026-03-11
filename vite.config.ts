import { Buffer } from 'node:buffer';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

type ScrapeResult = {
  name: string;
  description: string;
  supplierCostUsd: number | null;
  scrapedImageUrl: string | null;
  scrapedImageUrls?: string[];
  scrapedImageDataUrl: string | null;
  estimatedWeightKg: number | null;
};

const FALLBACKS = {
  WC_CONSUMER_KEY: 'ck_0665770d1cb16915173257e38c31259820dbb564',
  WC_CONSUMER_SECRET: 'cs_464b93021972bd7cc8d65de907bb6baf9369d43c',
  WP_APP_PASSWORD: 'fX9084er93sF18ehipGSxpkB',
  WP_MEDIA_USERNAME: '',
  WP_BASE_URL: 'https://kiwiglowcr.com',
};

const MOBILE_USER_AGENTS = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.141 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.165 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.201 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
];

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFrom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function extractFirstMatch(html: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1]) {
      return cleanText(match[1]);
    }
  }
  return null;
}

function safeJsonParse(raw: string): unknown | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function normalizeImageUrl(value: unknown, sourceUrl: string): string | null {
  if (!value) return null;
  if (Array.isArray(value)) return normalizeImageUrl(value[0], sourceUrl);
  if (typeof value !== 'string') return null;
  try {
    return new URL(value, sourceUrl).toString();
  } catch {
    return null;
  }
}

function normalizeImageUrls(value: unknown, sourceUrl: string): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .flatMap((item) => normalizeImageUrls(item, sourceUrl))
      .filter((item, index, self) => item.length > 0 && self.indexOf(item) === index);
  }
  if (typeof value !== 'string') return [];
  try {
    return [new URL(value, sourceUrl).toString()];
  } catch {
    return [];
  }
}

function parseUsdFromText(raw: string): number | null {
  const candidates = [...raw.matchAll(/\$\s?([0-9]{1,6}(?:[.,][0-9]{1,2})?)/g)];
  if (candidates.length === 0) return null;
  const value = Number.parseFloat(candidates[0][1].replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function parseEstimatedWeightKg(raw: string): number | null {
  const normalized = raw.toLowerCase().replace(/,/g, '.');
  const match = /(\d+(?:\.\d+)?)\s*(kg|g|lb|lbs|oz|ml|l)\b/.exec(normalized);
  if (!match) return null;

  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;

  const unit = match[2];
  if (unit === 'kg') return Number(value.toFixed(3));
  if (unit === 'g' || unit === 'ml') return Number((value / 1000).toFixed(3));
  if (unit === 'l') return Number(value.toFixed(3));
  if (unit === 'lb' || unit === 'lbs') return Number((value * 0.453592).toFixed(3));
  if (unit === 'oz') return Number((value * 0.0283495).toFixed(3));
  return null;
}

function extractLdJsonResult(html: string, sourceUrl: string): Partial<ScrapeResult> {
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let name = '';
  let description = '';
  let price: number | null = null;
  let image: string | null = null;
  const images: string[] = [];
  let estimatedWeightKg: number | null = null;

  function visitNode(node: unknown) {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) visitNode(item);
      return;
    }
    if (typeof node !== 'object') return;

    const entry = node as Record<string, unknown>;
    const nodeType = String(entry['@type'] || '').toLowerCase();

    if (!name && typeof entry.name === 'string') name = cleanText(entry.name);
    if (!description && typeof entry.description === 'string') description = cleanText(entry.description);
    const entryImages = normalizeImageUrls(entry.image, sourceUrl);
    entryImages.forEach((item) => {
      if (!images.includes(item)) images.push(item);
    });
    if (!image) image = entryImages[0] || normalizeImageUrl(entry.image, sourceUrl);

    const offers = entry.offers as Record<string, unknown> | Array<Record<string, unknown>> | undefined;
    if (offers && price === null) {
      const offerObj = Array.isArray(offers) ? offers[0] : offers;
      if (offerObj) {
        const rawPrice = offerObj.price;
        const parsed =
          typeof rawPrice === 'number'
            ? rawPrice
            : typeof rawPrice === 'string'
              ? Number.parseFloat(rawPrice.replace(',', '.'))
              : NaN;
        if (Number.isFinite(parsed) && parsed > 0) {
          price = Number(parsed.toFixed(2));
        }
      }
    }

    if (estimatedWeightKg === null) {
      const candidateWeight = [entry.weight, entry.size, entry.sku, entry.mpn, entry.model]
        .filter(Boolean)
        .map((item) => String(item))
        .join(' ');
      estimatedWeightKg = parseEstimatedWeightKg(candidateWeight);
    }

    if (nodeType.includes('product') || nodeType.includes('offer')) {
      if (!name && typeof entry.headline === 'string') name = cleanText(entry.headline);
    }
  }

  for (const scriptMatch of scripts) {
    const parsed = safeJsonParse(scriptMatch[1]);
    if (!parsed) continue;
    visitNode(parsed);
  }

  return {
    name: name || undefined,
    description: description || undefined,
    supplierCostUsd: price,
    scrapedImageUrl: image,
    scrapedImageUrls: images.slice(0, 4),
    estimatedWeightKg,
  };
}

function extractOpenGraphResult(html: string, sourceUrl: string): Partial<ScrapeResult> {
  const name =
    extractFirstMatch(html, [
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i,
      /<title>([^<]+)/i,
    ]) || undefined;

  const description =
    extractFirstMatch(html, [
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i,
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i,
    ]) || undefined;

  const ogImages = [...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/gi)]
    .map((match) => normalizeImageUrl(match[1], sourceUrl))
    .filter((item): item is string => Boolean(item));
  const twitterImages = [...html.matchAll(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)/gi)]
    .map((match) => normalizeImageUrl(match[1], sourceUrl))
    .filter((item): item is string => Boolean(item));
  const fallbackImage =
    extractFirstMatch(html, [
      /<img[^>]+src=["']([^"']+)["']/i,
    ]) || null;
  const normalizedFallbackImage = fallbackImage ? normalizeImageUrl(fallbackImage, sourceUrl) : null;
  const allImages = [...ogImages, ...twitterImages, ...(normalizedFallbackImage ? [normalizedFallbackImage] : [])]
    .filter((item, index, self) => item.length > 0 && self.indexOf(item) === index)
    .slice(0, 4);

  return {
    name,
    description,
    supplierCostUsd: parseUsdFromText(html),
    scrapedImageUrl: allImages[0] || null,
    scrapedImageUrls: allImages,
    estimatedWeightKg: parseEstimatedWeightKg(`${name || ''} ${description || ''} ${html}`),
  };
}

function mergeScrapeCandidates(primary: Partial<ScrapeResult>, fallback: Partial<ScrapeResult>): ScrapeResult {
  const mergedUrls = [
    ...(primary.scrapedImageUrls || []),
    ...(fallback.scrapedImageUrls || []),
    primary.scrapedImageUrl || '',
    fallback.scrapedImageUrl || '',
  ]
    .map((value) => String(value || '').trim())
    .filter((value, index, self) => value.length > 0 && self.indexOf(value) === index)
    .slice(0, 4);

  return {
    name: cleanText(primary.name || fallback.name || ''),
    description: cleanText(primary.description || fallback.description || ''),
    supplierCostUsd:
      primary.supplierCostUsd !== null && primary.supplierCostUsd !== undefined
        ? primary.supplierCostUsd
        : fallback.supplierCostUsd ?? null,
    scrapedImageUrl: mergedUrls[0] || primary.scrapedImageUrl || fallback.scrapedImageUrl || null,
    scrapedImageUrls: mergedUrls,
    scrapedImageDataUrl: primary.scrapedImageDataUrl || fallback.scrapedImageDataUrl || null,
    estimatedWeightKg:
      primary.estimatedWeightKg !== null && primary.estimatedWeightKg !== undefined
        ? primary.estimatedWeightKg
        : fallback.estimatedWeightKg ?? null,
  };
}

async function fetchHtmlWithMobileHeaders(targetUrl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const response = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'es-CR,es;q=0.9,en-US;q=0.8,en;q=0.7',
        'User-Agent': randomFrom(MOBILE_USER_AGENTS),
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
    if (!response.ok) {
      throw new Error(`Upstream ${response.status}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtmlWithPlaywright(
  targetUrl: string,
): Promise<{ html: string; mainImageUrl: string | null; imageUrls: string[]; screenshotDataUrl: string | null }> {
  let browser: { close: () => Promise<void> } | null = null;
  try {
    const playwright = await import('playwright');
    const userAgent = randomFrom(MOBILE_USER_AGENTS);

    browser = await playwright.chromium.launch({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
    });

    const context = await browser.newContext({
      userAgent,
      locale: 'en-US',
      timezoneId: 'America/Costa_Rica',
      viewport: {
        width: randomBetween(360, 430),
        height: randomBetween(760, 920),
      },
    });

    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await sleep(randomBetween(500, 1200));

    const scrollLoops = randomBetween(2, 5);
    for (let i = 0; i < scrollLoops; i += 1) {
      await page.mouse.wheel(0, randomBetween(380, 840));
      await sleep(randomBetween(320, 1150));
    }

    await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => undefined);
    await sleep(randomBetween(220, 680));

    const html = await page.content();
    const imageCandidates = await page.evaluate(() => {
      const entries = Array.from(document.images || []).map((img, index) => {
        const rect = img.getBoundingClientRect();
        const area = Math.max(rect.width, img.naturalWidth || 0) * Math.max(rect.height, img.naturalHeight || 0);
        return {
          index,
          src: (img as HTMLImageElement).currentSrc || img.src || '',
          area,
          visible: rect.width > 40 && rect.height > 40,
        };
      });
      return entries
        .filter((entry) => entry.src && entry.visible && entry.area > 12000)
        .sort((a, b) => b.area - a.area)
        .slice(0, 4);
    });

    const mainImageUrl = imageCandidates[0]?.src || null;
    const imageUrls = imageCandidates.map((entry) => entry.src).filter(Boolean);
    let screenshotBuffer: Buffer;
    if (typeof imageCandidates[0]?.index === 'number') {
      try {
        const imageLocator = page.locator('img').nth(imageCandidates[0].index);
        await imageLocator.scrollIntoViewIfNeeded();
        await sleep(randomBetween(180, 520));
        screenshotBuffer = await imageLocator.screenshot({ type: 'jpeg', quality: 80 });
      } catch {
        screenshotBuffer = await page.screenshot({ type: 'jpeg', quality: 72, fullPage: false });
      }
    } else {
      screenshotBuffer = await page.screenshot({ type: 'jpeg', quality: 72, fullPage: false });
    }
    const screenshotDataUrl = `data:image/jpeg;base64,${screenshotBuffer.toString('base64')}`;
    await context.close();
    await browser.close();
    browser = null;
    return { html, mainImageUrl, imageUrls, screenshotDataUrl };
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const wcKey = env.WC_CONSUMER_KEY || FALLBACKS.WC_CONSUMER_KEY;
  const wcSecret = env.WC_CONSUMER_SECRET || FALLBACKS.WC_CONSUMER_SECRET;
  const wpUser = env.WP_MEDIA_USERNAME || FALLBACKS.WP_MEDIA_USERNAME;
  const wpAppPassword = env.WP_APP_PASSWORD || FALLBACKS.WP_APP_PASSWORD;
  const wpBaseUrl = env.VITE_WP_URL || env.WP_BASE_URL || FALLBACKS.WP_BASE_URL;
  const basePath = env.VITE_BASE_PATH?.trim() || '/';

  const wcAuth = `Basic ${Buffer.from(`${wcKey}:${wcSecret}`).toString('base64')}`;
  const wpAuth =
    wpUser.trim().length > 0
      ? `Basic ${Buffer.from(`${wpUser}:${wpAppPassword}`).toString('base64')}`
      : '';

  function withWcCredentials(path: string): string {
    const [pathname, rawQuery] = path.split('?');
    const params = new URLSearchParams(rawQuery || '');
    if (!params.has('consumer_key')) params.set('consumer_key', wcKey);
    if (!params.has('consumer_secret')) params.set('consumer_secret', wcSecret);
    return `${pathname}?${params.toString()}`;
  }

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'loki-scraper-and-image-proxy',
        configureServer(server) {
          server.middlewares.use('/api/image-proxy', async (req, res) => {
            try {
              const requestUrl = new URL(req.url || '', 'http://localhost');
              const target = requestUrl.searchParams.get('url');
              if (!target) {
                res.statusCode = 400;
                res.end('Missing url param');
                return;
              }

              const targetUrl = new URL(target);
              const origin = `${targetUrl.protocol}//${targetUrl.host}`;
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 22000);
              const remote = await fetch(target, {
                signal: controller.signal,
                headers: {
                  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                  'Accept-Language': 'es-CR,es;q=0.9,en;q=0.8',
                  Referer: `${origin}/`,
                  Origin: origin,
                  'User-Agent': randomFrom(MOBILE_USER_AGENTS),
                },
              });
              clearTimeout(timer);
              if (!remote.ok) {
                res.statusCode = remote.status;
                res.end(`Upstream image fetch failed: ${remote.status}`);
                return;
              }

              const contentType = remote.headers.get('content-type') || 'application/octet-stream';
              if (!contentType.toLowerCase().startsWith('image/')) {
                res.statusCode = 502;
                res.end(`Upstream non-image content-type: ${contentType}`);
                return;
              }
              const buffer = Buffer.from(await remote.arrayBuffer());
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
              res.setHeader('Content-Type', contentType);
              res.statusCode = 200;
              res.end(buffer);
            } catch (error) {
              res.statusCode = 500;
              res.end(`Image proxy error: ${(error as Error).message}`);
            }
          });

          server.middlewares.use('/api/scrape-product', async (req, res) => {
            try {
              if ((req.method || 'GET').toUpperCase() !== 'GET') {
                res.statusCode = 405;
                res.end('Method not allowed');
                return;
              }

              const requestUrl = new URL(req.url || '', 'http://localhost');
              const rawTarget = requestUrl.searchParams.get('url') || '';
              if (!rawTarget.trim()) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ message: 'Missing url param' }));
                return;
              }

              const normalizedUrl = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
              const targetUrl = new URL(normalizedUrl).toString();
              const host = new URL(targetUrl).hostname.toLowerCase();
              const supported = ['victoriassecret.com', 'sephora.com', 'amazon.com', 'amazon.es'];
              const hostSupported = supported.some((domain) => host.includes(domain));

              let html = '';
              let usedPlaywright = false;
              let playwrightImageUrl: string | null = null;
              let playwrightImageUrls: string[] = [];
              let playwrightImageDataUrl: string | null = null;
              try {
                const playwrightResult = await fetchHtmlWithPlaywright(targetUrl);
                html = playwrightResult.html;
                playwrightImageUrl = playwrightResult.mainImageUrl;
                playwrightImageUrls = playwrightResult.imageUrls;
                playwrightImageDataUrl = playwrightResult.screenshotDataUrl;
                usedPlaywright = true;
              } catch {
                html = await fetchHtmlWithMobileHeaders(targetUrl);
              }

              const ldJsonData = extractLdJsonResult(html, targetUrl);
              const ogData = extractOpenGraphResult(html, targetUrl);
              const merged = mergeScrapeCandidates(
                {
                  ...ldJsonData,
                  scrapedImageUrl: ldJsonData.scrapedImageUrl || ogData.scrapedImageUrl || playwrightImageUrl || null,
                  scrapedImageUrls: [
                    ...playwrightImageUrls,
                    ldJsonData.scrapedImageUrl,
                    ogData.scrapedImageUrl,
                  ].filter((value, index, self) => Boolean(value) && self.indexOf(value) === index) as string[],
                  scrapedImageDataUrl: playwrightImageDataUrl,
                },
                ogData,
              );

              if (!merged.name && !merged.description && merged.supplierCostUsd === null) {
                res.statusCode = 502;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ message: 'No se pudo extraer información útil del producto.' }));
                return;
              }

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  ...merged,
                  source: usedPlaywright ? 'playwright' : 'metadata-fallback',
                  hostSupported,
                }),
              );
            } catch (error) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ message: `Scrape error: ${(error as Error).message}` }));
            }
          });
        },
      },
    ],
    server: {
      proxy: {
        '/api/wc': {
          target: `${wpBaseUrl}/wp-json`,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => withWcCredentials(path.replace(/^\/api\/wc/, '/wc/v3')),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('Authorization', wcAuth);
            });
            proxy.on('proxyRes', (_, req, res) => {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            });
          },
        },
        '/api/wp': {
          target: `${wpBaseUrl}/wp-json`,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api\/wp/, '/wp/v2'),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              if (wpAuth) {
                proxyReq.setHeader('Authorization', wpAuth);
              }
            });
            proxy.on('proxyRes', (_, req, res) => {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            });
          },
        },
        '/api/site': {
          target: wpBaseUrl,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api\/site/, '/'),
          configure: (proxy) => {
            proxy.on('proxyRes', (_, req, res) => {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            });
          },
        },
        '/api/translate': {
          target: 'https://translate.googleapis.com',
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api\/translate/, '/translate_a/single'),
        },
      },
    },
  };
});
