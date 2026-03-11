import type { LogisticsMode, ProductDraft, WooProduct } from '../types';
import { CATEGORY_OPTIONS, findCategoryBySlug } from './categories';

type Category = { id: number; slug: string; name: string };
type MediaUploadResponse = { id: number; source_url: string };
type ScrapedData = {
  name: string;
  description: string;
  supplierCostUsd: number | null;
  scrapedImageUrl: string | null;
  scrapedImageUrls?: string[];
  scrapedImageDataUrl?: string | null;
  estimatedWeightKg: number | null;
};
export type GeneratedPreview = {
  name: string;
  description: string;
  bulletPoints: string[];
};
export type HandshakeState = 'checking' | 'active' | 'error';

export type HandshakeResult = {
  state: HandshakeState;
  message: string;
};
export type ImageUrlCheckResult = {
  url: string;
  ok: boolean;
  status: number;
  message: string;
};

const LOCAL_PROXY_ORIGIN = 'http://localhost:5173';
const MEDIA_CACHE_KEY = 'kiwiglow_media_cache_v1';
const MAX_PRODUCT_IMAGES = 4;
const LOCAL_PRODUCTS_KEY = 'kiwiglow_local_products_v1';

function isLocalPublishMode(): boolean {
  const mode = (import.meta.env.VITE_PUBLISH_MODE as string | undefined)?.toLowerCase();
  return mode === 'local';
}

type CachedMediaRecord = {
  id: number;
  sourceUrl: string;
  updatedAt: number;
};

function resolveApiPath(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  if (typeof window === 'undefined') {
    return path;
  }

  // In development, always use same-origin so Vite proxy works regardless of local port.
  if (import.meta.env.DEV) {
    return path;
  }

  return `${LOCAL_PROXY_ORIGIN}${path}`;
}

function readMediaCache(): Record<string, CachedMediaRecord> {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(MEDIA_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedMediaRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMediaCache(cache: Record<string, CachedMediaRecord>) {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(MEDIA_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage write failures.
  }
}

function getCachedMediaByUrl(imageUrl: string): CachedMediaRecord | null {
  const cache = readMediaCache();
  const record = cache[imageUrl];
  if (!record) return null;

  // Keep cache valid for 7 days.
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  if (Date.now() - record.updatedAt > maxAgeMs) {
    delete cache[imageUrl];
    writeMediaCache(cache);
    return null;
  }
  return record;
}

function setCachedMediaByUrl(imageUrl: string, media: { id: number; sourceUrl: string }) {
  const cache = readMediaCache();
  cache[imageUrl] = { id: media.id, sourceUrl: media.sourceUrl, updatedAt: Date.now() };
  writeMediaCache(cache);
}

type LocalProductRecord = WooProduct & { createdAt: number };

function readLocalProducts(): LocalProductRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PRODUCTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalProductRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalProducts(products: LocalProductRecord[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCAL_PRODUCTS_KEY, JSON.stringify(products));
}

function toLocalCategory(slug: string): { id: number; name: string; slug: string } {
  const index = CATEGORY_OPTIONS.findIndex((item) => item.slug === slug);
  const found = CATEGORY_OPTIONS[index];
  if (found) {
    return { id: 1000 + index + 1, name: found.name, slug: found.slug };
  }
  return { id: 1999, name: slug, slug };
}

function nextLocalProductId(products: LocalProductRecord[]): number {
  const maxId = products.reduce((max, item) => Math.max(max, item.id), 0);
  return maxId + 1;
}

async function fileToDataUrl(file: File): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('No se pudo leer imagen local.'));
    reader.readAsDataURL(file);
  });
}

async function createLocalProduct(draft: ProductDraft): Promise<WooProduct> {
  const products = readLocalProducts();
  const id = nextLocalProductId(products);
  const collectedImages = draft.scrapedImageUrls.slice(0, MAX_PRODUCT_IMAGES);
  if (collectedImages.length === 0 && draft.imageFile) {
    const manualImage = await fileToDataUrl(draft.imageFile);
    if (manualImage) {
      collectedImages.push(manualImage);
    }
  }

  const record: LocalProductRecord = {
    id,
    name: draft.name,
    description: draft.description,
    regular_price: toCrcPrice(
      calculateFinalPriceCrc(draft.supplierCostUsd, draft.exchangeRate, draft.marginPercent),
    ),
    stock_status: draft.logistics === 'local' ? 'instock' : 'onbackorder',
    permalink: `${window.location.origin}/shop?product=${id}`,
    categories: [toLocalCategory(draft.categorySlug)],
    images: collectedImages.map((src) => ({ src })),
    createdAt: Date.now(),
  };

  writeLocalProducts([record, ...products]);
  return record;
}

async function apiFetch(path: string, init?: RequestInit, timeoutMs = 15000): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase();
  const shouldBustCache = method === 'GET' || method === 'HEAD';
  const cacheBustedPath = shouldBustCache
    ? `${path}${path.includes('?') ? '&' : '?'}_kgts=${Date.now()}`
    : path;
  const url = resolveApiPath(cacheBustedPath);
  const headers = new Headers(init?.headers);
  headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  headers.set('Pragma', 'no-cache');
  headers.set('Expires', '0');
  const executeFetch = async (): Promise<Response> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        headers,
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    try {
      return await executeFetch();
    } catch (firstError) {
      const firstMessage = firstError instanceof Error ? firstError.message : String(firstError);
      const firstName = firstError instanceof Error ? firstError.name : '';

      if (firstName === 'AbortError' || firstMessage.includes('signal is aborted')) {
        throw new Error(`Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s).`);
      }

      if (firstMessage.includes('Failed to fetch')) {
        return await executeFetch();
      }
      throw firstError;
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('signal is aborted')) {
      throw new Error(`Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s).`);
    }
    throw error;
  }
}

const LOGISTICS_CATEGORIES: Record<LogisticsMode, { slug: string; name: string; leadTime: string }> = {
  local: { slug: 'stock-local', name: 'Stock Local', leadTime: '1-2 dias' },
  preorder: {
    slug: 'bajo-pedido-internacional',
    name: 'Bajo Pedido Internacional',
    leadTime: '15-22 dias',
  },
};

function toCurrency(value: number) {
  return Number.isFinite(value) ? value.toFixed(2) : '0.00';
}

function toCrcPrice(value: number) {
  return Number.isFinite(value) ? value.toFixed(0) : '0';
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json()) as T;
  }

  const raw = await response.text();
  let message = raw || `Request failed with status ${response.status}`;

  try {
    const parsed = JSON.parse(raw) as { message?: string; code?: string };
    if (parsed?.message) {
      message = parsed.code ? `${parsed.message} (${parsed.code})` : parsed.message;
    }
  } catch {
    // Keep raw message when body is not valid JSON.
  }

  throw new Error(`[${response.status}] ${message}`);
}

async function ensureCategoryBySlug(config: { slug: string; name: string }): Promise<number> {
  const query = new URLSearchParams({ slug: config.slug });

  const existing = await apiFetch(`/api/wc/products/categories?${query.toString()}`);
  const existingData = await parseJsonOrThrow<Category[]>(existing);
  if (existingData.length > 0) {
    return existingData[0].id;
  }

  const created = await apiFetch('/api/wc/products/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: config.name, slug: config.slug }),
  });
  const createdData = await parseJsonOrThrow<Category>(created);
  return createdData.id;
}

async function ensureLogisticsCategory(mode: LogisticsMode): Promise<number> {
  return ensureCategoryBySlug(LOGISTICS_CATEGORIES[mode]);
}

async function ensureOfficialCategory(slug: string): Promise<number> {
  const selected = findCategoryBySlug(slug);
  if (!selected) {
    throw new Error(`Categoria invalida: ${slug}`);
  }
  return ensureCategoryBySlug({ slug: selected.slug, name: selected.name });
}

async function uploadMediaBuffer(
  data: ArrayBuffer,
  fileName: string,
  mimeType: string,
): Promise<{ id: number; sourceUrl: string }> {
  const response = await apiFetch('/api/wp/media', {
    method: 'POST',
    headers: {
      'Content-Type': mimeType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
    },
    body: new Uint8Array(data),
  });

  const media = await parseJsonOrThrow<MediaUploadResponse>(response);
  return { id: media.id, sourceUrl: media.source_url };
}

async function uploadMediaFile(file: File): Promise<{ id: number; sourceUrl: string }> {
  const buffer = await file.arrayBuffer();
  return uploadMediaBuffer(buffer, file.name, file.type);
}

function sanitizeFileName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function transferExternalImageToFile(
  imageUrl: string,
  productName: string,
): Promise<File> {
  const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(imageUrl)}`;
  const response = await apiFetch(proxyUrl, undefined, 25000);
  if (!response.ok) {
    throw new Error(`No se pudo obtener imagen externa: ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || 'image/jpeg';
  const ext = contentType.includes('png')
    ? 'png'
    : contentType.includes('webp')
      ? 'webp'
      : 'jpg';
  const base = sanitizeFileName(productName || 'producto');
  const buffer = await response.arrayBuffer();
  return new File([buffer], `${base}.${ext}`, { type: contentType });
}

async function dataUrlToFile(dataUrl: string, productName: string): Promise<File> {
  const response = await fetch(dataUrl);
  if (!response.ok) {
    throw new Error('No se pudo procesar imagen embebida del scraper.');
  }
  const blob = await response.blob();
  const mimeType = blob.type || 'image/jpeg';
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  const base = sanitizeFileName(productName || 'producto');
  return new File([blob], `${base}.${ext}`, { type: mimeType });
}

export function calculateFinalPriceCrc(
  supplierCostUsd: number | null,
  exchangeRate: number,
  marginPercent: number,
): number {
  if (supplierCostUsd === null || !Number.isFinite(supplierCostUsd)) {
    return 0;
  }
  const raw = supplierCostUsd * exchangeRate * (1 + marginPercent / 100);
  return Math.round(raw / 100) * 100;
}

function aiToneEsCr(text: string): string {
  const replacements: Array<[RegExp, string]> = [
    [/\bsoft\b/gi, 'suave'],
    [/\blightweight\b/gi, 'liviano'],
    [/\bpremium\b/gi, 'premium'],
    [/\bmoisturizing\b/gi, 'hidratante'],
    [/\bglowing\b/gi, 'radiante'],
    [/\banti-aging\b/gi, 'anti edad'],
    [/\bskin\b/gi, 'piel'],
    [/\bface\b/gi, 'rostro'],
  ];

  let output = text;
  for (const [pattern, replacement] of replacements) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

function polishSpanishCopy(text: string): string {
  const cleaned = aiToneEsCr(text)
    .replace(/\s+/g, ' ')
    .replace(/\s([,.;:!?])/g, '$1')
    .replace(/\bwireless bra\b/gi, 'brasier sin varilla')
    .replace(/\bmemory foam\b/gi, 'espuma de memoria')
    .replace(/\bpush-up\b/gi, 'realce')
    .replace(/\blightly lined\b/gi, 'forro ligero')
    .replace(/\blogo\b/gi, 'logo')
    .trim();
  if (!cleaned) return '';
  const normalizedBrands = normalizeKnownBrands(cleaned);
  const withPunctuation = /[.!?]$/.test(normalizedBrands)
    ? normalizedBrands
    : `${normalizedBrands}.`;
  return withPunctuation;
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

const BRAND_GLOSSARY: Array<{ canonical: string; patterns: RegExp[]; normalizePatterns: RegExp[] }> = [
  {
    canonical: "Victoria's Secret",
    patterns: [
      /\bvictoria'?s?\s+secret\b/i,
      /\bvictoria\s+secret\b/i,
      /\bvictorias\s+secret\b/i,
    ],
    normalizePatterns: [
      /\bvictoria'?s?\s+secret\b/gi,
      /\bsecreto\s+de\s+victoria\b/gi,
      /\bvictoria\s+secreto\b/gi,
      /\bvictoria\s+secret\b/gi,
    ],
  },
];

function detectKnownBrands(text: string): string[] {
  return BRAND_GLOSSARY.filter((entry) => entry.patterns.some((pattern) => pattern.test(text))).map(
    (entry) => entry.canonical,
  );
}

function normalizeKnownBrands(text: string): string {
  let output = text;
  for (const entry of BRAND_GLOSSARY) {
    for (const pattern of entry.normalizePatterns) {
      output = output.replace(pattern, entry.canonical);
    }
  }
  return output;
}

function extractBrandCandidates(rawTitle: string): string[] {
  const byPattern = /(?:by|de)\s+([A-Z][A-Za-z0-9&+\-]+(?:\s+[A-Z][A-Za-z0-9&+\-]+){0,2})/g;
  const allCaps = /\b[A-Z]{2,}\b/g;
  const titlePrefix = /^([A-Z][A-Za-z0-9&+\-]+(?:\s+[A-Z][A-Za-z0-9&+\-]+){0,2})/;

  const fromBy = [...rawTitle.matchAll(byPattern)].map((m) => cleanText(m[1]));
  const fromCaps = [...rawTitle.matchAll(allCaps)].map((m) => cleanText(m[0]));
  const prefix = titlePrefix.exec(rawTitle)?.[1] ? [cleanText(titlePrefix.exec(rawTitle)![1])] : [];
  return unique([...fromBy, ...fromCaps, ...prefix]).filter((term) => term.length >= 2);
}

function protectTerms(text: string, terms: string[]) {
  let protectedText = text;
  const map: Array<{ placeholder: string; value: string }> = [];
  terms.forEach((term, index) => {
    const placeholder = `__BRAND_${index}__`;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    if (regex.test(protectedText)) {
      protectedText = protectedText.replace(regex, placeholder);
      map.push({ placeholder, value: term });
    }
  });
  return { protectedText, map };
}

function restoreTerms(text: string, map: Array<{ placeholder: string; value: string }>) {
  return map.reduce((acc, item) => acc.replace(new RegExp(item.placeholder, 'g'), item.value), text);
}

async function translateTextToEs(text: string, protectedTerms: string[] = []): Promise<string> {
  const trimmed = cleanText(text);
  if (!trimmed) {
    return '';
  }
  const protection = protectTerms(trimmed, protectedTerms);

  try {
    const query = new URLSearchParams({
      client: 'gtx',
      sl: 'auto',
      tl: 'es',
      dt: 't',
      q: protection.protectedText,
    });
    const response = await apiFetch(`/api/translate?${query.toString()}`);
    const data = await parseJsonOrThrow<unknown>(response);
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const translated = (data[0] as unknown[])
        .map((chunk) => (Array.isArray(chunk) ? String(chunk[0] ?? '') : ''))
        .join('');
      return polishSpanishCopy(restoreTerms(translated, protection.map));
    }
  } catch {
    // Fallback below.
  }

  return polishSpanishCopy(restoreTerms(protection.protectedText, protection.map));
}

function toCostaRicaSalesTone(name: string, description: string): { title: string; body: string } {
  const title = name
    .replace(/^Producto\s*/i, '')
    .replace(/\bpara\b\s*$/i, '')
    .trim();
  const body = description
    ? `${description} Ideal para clientas en Costa Rica que buscan comodidad y estilo todo el dia.`
    : 'Producto listo para tu tienda con enfoque comercial para clientas en Costa Rica.';

  return {
    title: title.length > 0 ? title : 'Producto destacado',
    body: body,
  };
}

function splitPotentialBullets(raw: string): string[] {
  return raw
    .split(/\r?\n|•|;|\|/)
    .flatMap((line) => line.split(/(?<=[.])\s+/))
    .map((line) => cleanText(line.replace(/^[-*•]\s*/, '')))
    .filter((line) => line.length > 0);
}

export async function generatePreviewFromRaw(rawText: string): Promise<GeneratedPreview> {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => cleanText(line))
    .filter(Boolean);

  const rawTitle = lines[0] || 'Producto Importado';
  const rawDescription = lines.slice(1).join(' ');
  const detectedBrands = detectKnownBrands(`${rawTitle} ${rawDescription}`);
  const brandCandidates = unique([...detectedBrands, ...extractBrandCandidates(rawTitle)]);

  const [translatedTitle, translatedDescription] = await Promise.all([
    translateTextToEs(rawTitle, brandCandidates),
    translateTextToEs(rawDescription, brandCandidates),
  ]);
  const tone = toCostaRicaSalesTone(translatedTitle, translatedDescription);

  const bulletCandidates = splitPotentialBullets(lines.slice(1).join('\n')).slice(0, 12);
  let bullets: string[] = [];
  if (bulletCandidates.length > 0) {
    const translatedBullets = await Promise.all(
      bulletCandidates.slice(0, 6).map((item) => translateTextToEs(item, brandCandidates)),
    );
    bullets = translatedBullets.map((item) => polishSpanishCopy(item)).filter(Boolean);
  }

  if (bullets.length === 0 && translatedDescription) {
    bullets = splitPotentialBullets(translatedDescription).slice(0, 6);
  }

  return {
    name: tone.title,
    description: tone.body,
    bulletPoints: bullets,
  };
}

export async function fetchProducts(): Promise<WooProduct[]> {
  if (isLocalPublishMode()) {
    return readLocalProducts()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ createdAt, ...product }) => product);
  }

  const query = new URLSearchParams({
    per_page: '30',
    orderby: 'date',
    order: 'desc',
    status: 'any',
  });

  const response = await apiFetch(`/api/wc/products?${query.toString()}`);
  return parseJsonOrThrow<WooProduct[]>(response);
}

export async function fetchStorefrontProducts(): Promise<WooProduct[]> {
  if (isLocalPublishMode()) {
    return readLocalProducts()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ createdAt, ...product }) => product);
  }

  const query = new URLSearchParams({
    per_page: '40',
    orderby: 'date',
    order: 'desc',
    status: 'publish',
  });

  const response = await apiFetch(`/api/wc/products?${query.toString()}`);
  return parseJsonOrThrow<WooProduct[]>(response);
}

export async function ensureOfficialCategories(): Promise<void> {
  if (isLocalPublishMode()) return;
  await Promise.all(
    CATEGORY_OPTIONS.map((category) =>
      ensureCategoryBySlug({ slug: category.slug, name: category.name }),
    ),
  );
}

export async function deleteProduct(productId: number): Promise<void> {
  if (isLocalPublishMode()) {
    const products = readLocalProducts().filter((item) => item.id !== productId);
    writeLocalProducts(products);
    return;
  }
  const response = await apiFetch(`/api/wc/products/${productId}?force=true`, { method: 'DELETE' });
  await parseJsonOrThrow<unknown>(response);
}

export async function createProduct(
  draft: ProductDraft,
  hooks?: { onStatus?: (message: string) => void },
): Promise<WooProduct> {
  if (isLocalPublishMode()) {
    hooks?.onStatus?.('Modo local: guardando producto en simulación localhost...');
    return createLocalProduct(draft);
  }

  const [officialCategoryId, logisticsCategoryId] = await Promise.all([
    ensureOfficialCategory(draft.categorySlug),
    ensureLogisticsCategory(draft.logistics),
  ]);
  const categoryIds = [officialCategoryId, logisticsCategoryId];
  if (!draft.imageFile) {
    if (draft.scrapedImageUrls.length === 0) {
      hooks?.onStatus?.('Publicando sin imagen principal...');
      return createWooProduct(draft, categoryIds, [], []);
    }
  }
  const uploadedImages: Array<{ id: number; sourceUrl: string }> = [];
  const failedImageUrls: string[] = [];
  if (draft.scrapedImageUrls.length > 0) {
    const urls = draft.scrapedImageUrls.slice(0, MAX_PRODUCT_IMAGES);
    for (let index = 0; index < urls.length; index += 1) {
      const imageUrl = urls[index];
      hooks?.onStatus?.(`Procesando imagen ${index + 1}/${urls.length}...`);
      try {
        if (/^data:image\//i.test(imageUrl)) {
          const sourceFile = await dataUrlToFile(imageUrl, `${draft.name}-${index + 1}`);
          const uploadedImage = await uploadMediaFile(sourceFile);
          uploadedImages.push(uploadedImage);
          continue;
        }

        const cached = getCachedMediaByUrl(imageUrl);
        if (cached) {
          uploadedImages.push({ id: cached.id, sourceUrl: cached.sourceUrl });
          continue;
        }

        const sourceFile = await transferExternalImageToFile(imageUrl, `${draft.name}-${index + 1}`);
        const uploadedImage = await uploadMediaFile(sourceFile);
        setCachedMediaByUrl(imageUrl, uploadedImage);
        uploadedImages.push(uploadedImage);
      } catch {
        failedImageUrls.push(imageUrl);
      }
    }
    if (failedImageUrls.length > 0) {
      hooks?.onStatus?.(
        `Algunas imágenes no se pudieron subir (${failedImageUrls.length}). Se publicará con las disponibles.`,
      );
    }
    hooks?.onStatus?.(`Imágenes vinculadas (${uploadedImages.length}). Creando borrador...`);
    return createWooProduct(draft, categoryIds, uploadedImages, urls);
  }

  const sourceFile = draft.imageFile as File;
  try {
    hooks?.onStatus?.('Subiendo imagen seleccionada...');
    const uploadedImage = await uploadMediaFile(sourceFile);
    hooks?.onStatus?.(`Imagen vinculada (ID ${uploadedImage.id}). Creando borrador...`);
    return createWooProduct(draft, categoryIds, [uploadedImage], []);
  } catch (error) {
    hooks?.onStatus?.(
      `No se pudo subir la imagen manual (${(error as Error).message}). Publicando sin imagen principal...`,
    );
    return createWooProduct(draft, categoryIds, [], []);
  }
}

async function createWooProduct(
  draft: ProductDraft,
  categoryIds: number[],
  uploadedImages: Array<{ id: number; sourceUrl: string }>,
  sourceImageUrls: string[],
): Promise<WooProduct> {
  const primaryImage = uploadedImages[0];
  const finalPrice = calculateFinalPriceCrc(
    draft.supplierCostUsd,
    draft.exchangeRate,
    draft.marginPercent,
  );
  const logisticsConfig = LOGISTICS_CATEGORIES[draft.logistics];
  const effectiveDeliveryNote =
    draft.logistics === 'preorder' && draft.preorderEta.trim().length > 0
      ? draft.preorderEta.trim()
      : logisticsConfig.leadTime;
  const bulletLines = draft.bulletPoints.map((item) => `- ${item}`).join('\n');
  const variantSummary = draft.selectedVariants
    .map((group) =>
      group.values.length > 0 ? `${group.name}: ${group.values.join(', ')}` : '',
    )
    .filter(Boolean)
    .join(' | ');
  const descriptionFinal = [draft.description, bulletLines, variantSummary].filter(Boolean).join('\n\n');

  const basePayload = {
    name: draft.name,
    type: 'simple',
    status: 'publish',
    description: descriptionFinal,
    regular_price: toCrcPrice(finalPrice),
    weight: draft.estimatedWeightKg !== null ? draft.estimatedWeightKg.toFixed(3) : '',
    stock_status: draft.logistics === 'local' ? 'instock' : 'onbackorder',
    backorders: draft.logistics === 'local' ? 'no' : 'notify',
    manage_stock: false,
    categories: categoryIds.map((id) => ({ id })),
    ...(primaryImage ? { featured_media: primaryImage.id } : {}),
    ...(uploadedImages.length > 0
      ? { images: uploadedImages.slice(0, MAX_PRODUCT_IMAGES).map((image) => ({ id: image.id })) }
      : {}),
    meta_data: [
      { key: 'supplier_cost_usd', value: toCurrency(draft.supplierCostUsd ?? 0) },
      { key: 'exchange_rate', value: toCurrency(draft.exchangeRate) },
      { key: 'margin_percent', value: toCurrency(draft.marginPercent) },
      { key: 'estimated_weight_kg', value: draft.estimatedWeightKg ?? '' },
      { key: 'delivery_note', value: effectiveDeliveryNote },
      {
        key: 'source_media_urls',
        value:
          uploadedImages.length > 0
            ? uploadedImages.map((image) => image.sourceUrl).join(' | ')
            : sourceImageUrls.join(' | '),
      },
      {
        key: 'variant_options',
        value: draft.selectedVariants
          .map((group) => `${group.name}: ${group.values.join(', ')}`)
          .filter(Boolean)
          .join(' | '),
      },
    ],
  };

  const requestProductCreation = async (payload: object) =>
    apiFetch('/api/wc/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

  const response = await requestProductCreation(basePayload);

  return parseJsonOrThrow<WooProduct>(response);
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

function extractUsdPrice(html: string): number | null {
  const candidates = [...html.matchAll(/\$\s?([0-9]{1,6}(?:[.,][0-9]{1,2})?)/g)];
  if (candidates.length === 0) {
    return null;
  }
  const raw = candidates[0][1].replace(',', '.');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

function extractEstimatedWeightKg(raw: string): number | null {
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

function toJinaMirrorUrl(sourceUrl: string): string {
  const clean = sourceUrl.replace(/^https?:\/\//i, '');
  return `https://r.jina.ai/http://${clean}`;
}

export async function importProductFromUrl(rawUrl: string): Promise<ScrapedData> {
  const input = rawUrl.trim();
  if (!input) {
    throw new Error('Debes ingresar una URL para importar.');
  }

  const normalizedUrl = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  const targetUrl = new URL(normalizedUrl).toString();

  try {
    const scrapeResponse = await apiFetch(
      `/api/scrape-product?url=${encodeURIComponent(targetUrl)}`,
      undefined,
      60000,
    );
    const scraped = await parseJsonOrThrow<ScrapedData>(scrapeResponse);
    return {
      name: cleanText(scraped.name || ''),
      description: cleanText(scraped.description || ''),
      supplierCostUsd: scraped.supplierCostUsd,
      scrapedImageUrl: scraped.scrapedImageUrl,
      scrapedImageUrls: scraped.scrapedImageUrls || [],
      scrapedImageDataUrl: scraped.scrapedImageDataUrl ?? null,
      estimatedWeightKg: scraped.estimatedWeightKg,
    };
  } catch {
    // Fallback to Jina mirror when local scraper cannot bypass protection.
  }

  const directResponse = await apiFetch(toJinaMirrorUrl(targetUrl), undefined, 45000);
  if (!directResponse.ok) {
    throw new Error(`Scraping bloqueado: ${directResponse.status}`);
  }

  const html = await directResponse.text();
  const name =
    extractFirstMatch(html, [
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i,
      /<title>([^<]+)/i,
    ]) || '';

  const description =
    extractFirstMatch(html, [
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i,
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i,
    ]) || '';

  const image =
    extractFirstMatch(html, [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)/i,
      /<img[^>]+src=["']([^"']+)["']/i,
    ]) || null;

  const resolvedImage =
    image && image.startsWith('http') ? image : image ? new URL(image, targetUrl).toString() : null;

  return {
    name,
    description,
    supplierCostUsd: extractUsdPrice(html),
    scrapedImageUrl: resolvedImage,
    scrapedImageUrls: resolvedImage ? [resolvedImage] : [],
    scrapedImageDataUrl: null,
    estimatedWeightKg: extractEstimatedWeightKg(`${name}\n${description}\n${html}`),
  };
}

export async function validateImageUrls(urls: string[]): Promise<ImageUrlCheckResult[]> {
  const checks = await Promise.all(
    urls.map(async (url) => {
      const target = cleanText(url);
      if (!target) {
        return { url, ok: false, status: 0, message: 'URL vacia' } satisfies ImageUrlCheckResult;
      }

      try {
        const response = await apiFetch(
          `/api/image-proxy?url=${encodeURIComponent(target)}`,
          undefined,
          12000,
        );
        if (!response.ok) {
          return {
            url: target,
            ok: false,
            status: response.status,
            message: `Upstream ${response.status}`,
          } satisfies ImageUrlCheckResult;
        }

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.startsWith('image/')) {
          return {
            url: target,
            ok: false,
            status: 200,
            message: `Contenido no imagen (${contentType || 'desconocido'})`,
          } satisfies ImageUrlCheckResult;
        }

        return { url: target, ok: true, status: 200, message: 'OK' } satisfies ImageUrlCheckResult;
      } catch (error) {
        return {
          url: target,
          ok: false,
          status: 0,
          message: (error as Error).message || 'Error desconocido',
        } satisfies ImageUrlCheckResult;
      }
    }),
  );

  return checks;
}

export async function checkWordPressHandshake(): Promise<HandshakeResult> {
  if (isLocalPublishMode()) {
    return { state: 'active', message: 'Modo local activo (sin WordPress remoto)' };
  }
  try {
    const response = await apiFetch('/api/wp/users/me');
    const data = await parseJsonOrThrow<{ id?: number }>(response);
    if (typeof data.id === 'number') {
      return { state: 'active', message: 'Handshake activo' };
    }
    return { state: 'error', message: 'Respuesta invalida de WordPress' };
  } catch (error) {
    const message = (error as Error).message;
    if (message.includes('Failed to fetch')) {
      return {
        state: 'error',
        message: 'Proxy local caido. Inicia el dashboard en http://localhost:5173 con el .bat.',
      };
    }
    if (message.includes('invalid_username')) {
      return {
        state: 'error',
        message:
          'Usuario WP invalido. Define WP_MEDIA_USERNAME en .env.local (usuario o correo del App Password).',
      };
    }
    if (message.includes('401')) {
      return {
        state: 'error',
        message:
          'Sin autorizacion WordPress. Revisa WP_MEDIA_USERNAME y WP_APP_PASSWORD en .env.local.',
      };
    }
    return { state: 'error', message: `Sin handshake: ${message}` };
  }
}

export async function checkWooHandshake(): Promise<HandshakeResult> {
  if (isLocalPublishMode()) {
    return { state: 'active', message: 'Modo local activo (sin WooCommerce remoto)' };
  }
  try {
    const response = await apiFetch('/api/wc/products?per_page=1');
    const data = await parseJsonOrThrow<unknown[]>(response);
    if (Array.isArray(data)) {
      return { state: 'active', message: 'WooCommerce API activa' };
    }
    return { state: 'error', message: 'Respuesta invalida de WooCommerce' };
  } catch (error) {
    const message = (error as Error).message;
    if (message.includes('Failed to fetch')) {
      return {
        state: 'error',
        message: 'Proxy local caido. Inicia el dashboard en http://localhost:5173 con el .bat.',
      };
    }
    if (message.includes('401')) {
      return {
        state: 'error',
        message: 'Sin autorizacion WooCommerce. Revisa consumer key/secret.',
      };
    }
    return { state: 'error', message: `Sin handshake WooCommerce: ${message}` };
  }
}
