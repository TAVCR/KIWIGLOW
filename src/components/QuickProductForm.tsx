import { useEffect, useMemo, useState } from 'react';
import {
  calculateFinalPriceCrc,
  generatePreviewFromRaw,
  importProductFromUrl,
  validateImageUrls,
} from '../lib/api';
import type { LogisticsMode, ProductDraft } from '../types';
import { CATEGORY_OPTIONS, DEFAULT_CATEGORY_SLUG } from '../lib/categories';

type QuickProductFormProps = {
  loading: boolean;
  onSubmit: (draft: ProductDraft) => Promise<void>;
  onToast: (message: string) => void;
};

type Step = 1 | 2 | 3;
type VariantGroup = { id: number; name: string; valuesInput: string; selectedValues: string[] };
type CurrencyMode = 'usd' | 'crc';
type EntryMode = 'manual' | 'scraper';

const initialLogistics: LogisticsMode = 'local';
const defaultExchangeRate = 515;
const MAX_IMAGE_URLS = 4;

function parseOptions(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseImageUrls(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .flatMap((line) => {
      const trimmed = line.trim();
      if (!trimmed) return [];
      if (/^data:image\//i.test(trimmed)) return [trimmed];
      return trimmed
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    })
    .filter(Boolean);
}

function toDisplayImageSrc(url: string): string {
  const normalized = url.trim();
  if (!normalized) return '';
  if (/^data:image\//i.test(normalized)) return normalized;
  return `/api/image-proxy?url=${encodeURIComponent(normalized)}`;
}

export function QuickProductForm({ loading, onSubmit, onToast }: QuickProductFormProps) {
  const [step, setStep] = useState<Step>(1);
  const [rawText, setRawText] = useState('');
  const [originalUsdInput, setOriginalUsdInput] = useState('');
  const [originalCrcInput, setOriginalCrcInput] = useState('');
  const [exchangeRate, setExchangeRate] = useState(defaultExchangeRate);
  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('usd');
  const [lastEditedCurrency, setLastEditedCurrency] = useState<CurrencyMode>('usd');
  const [originalImageUrlsInput, setOriginalImageUrlsInput] = useState('');
  const [marginPercent, setMarginPercent] = useState(30);
  const [estimatedWeightKgInput, setEstimatedWeightKgInput] = useState('');
  const [categorySlug, setCategorySlug] = useState(DEFAULT_CATEGORY_SLUG);
  const [variantGroups, setVariantGroups] = useState<VariantGroup[]>([]);
  const [previewGenerated, setPreviewGenerated] = useState(false);
  const [previewName, setPreviewName] = useState('');
  const [previewDescription, setPreviewDescription] = useState('');
  const [previewBullets, setPreviewBullets] = useState<string[]>([]);
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [logistics, setLogistics] = useState<LogisticsMode>(initialLogistics);
  const [preorderEta, setPreorderEta] = useState('15-22 dias');
  const [error, setError] = useState<string | null>(null);
  const [testingImageUrls, setTestingImageUrls] = useState(false);
  const [imageUrlChecks, setImageUrlChecks] = useState<
    Array<{ url: string; ok: boolean; status: number; message: string }>
  >([]);
  const [supplierUrl, setSupplierUrl] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [entryMode, setEntryMode] = useState<EntryMode>('scraper');
  const [manualImageUrlInput, setManualImageUrlInput] = useState('');

  function setImageUrlsWithLimit(raw: string) {
    const parsed = parseImageUrls(raw);
    if (parsed.length > MAX_IMAGE_URLS) {
      onToast(`Máximo ${MAX_IMAGE_URLS} imágenes por artículo. Se conservaron las primeras ${MAX_IMAGE_URLS}.`);
    }
    setOriginalImageUrlsInput(parsed.slice(0, MAX_IMAGE_URLS).join('\n'));
  }

  const originalUsd = useMemo(() => {
    const parsed = Number.parseFloat(originalUsdInput);
    return Number.isFinite(parsed) ? parsed : null;
  }, [originalUsdInput]);

  const finalCrc = useMemo(
    () => calculateFinalPriceCrc(originalUsd, exchangeRate, marginPercent),
    [originalUsd, marginPercent],
  );
  const finalUsd = useMemo(() => {
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) return 0;
    return finalCrc / exchangeRate;
  }, [finalCrc, exchangeRate]);
  const originalImageUrls = useMemo(() => parseImageUrls(originalImageUrlsInput), [originalImageUrlsInput]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setImagePreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile]);

  function addVariantGroup() {
    setVariantGroups((prev) => [
      ...prev,
      { id: Date.now() + Math.floor(Math.random() * 1000), name: '', valuesInput: '', selectedValues: [] },
    ]);
  }

  function removeVariantGroup(id: number) {
    setVariantGroups((prev) => prev.filter((item) => item.id !== id));
  }

  function updateVariantGroup(
    id: number,
    updater: (group: VariantGroup) => VariantGroup,
  ) {
    setVariantGroups((prev) => prev.map((group) => (group.id === id ? updater(group) : group)));
  }

  function toggleVariantValue(groupId: number, value: string) {
    updateVariantGroup(groupId, (group) => {
      if (group.selectedValues.includes(value)) {
        return { ...group, selectedValues: group.selectedValues.filter((item) => item !== value) };
      }
      return { ...group, selectedValues: [...group.selectedValues, value] };
    });
  }

  function handleImagePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          const extension = item.type.includes('png') ? 'png' : 'jpg';
          const pasted = new File([file], `clipboard-${Date.now()}.${extension}`, { type: file.type });
          setImageFile(pasted);
          onToast('Imagen pegada desde portapapeles.');
          event.preventDefault();
          return;
        }
      }
    }
  }

  async function generatePreview() {
    setError(null);
    if (!rawText.trim()) {
      setError('Pega los datos en bruto para generar previsualizacion.');
      return;
    }
    setGeneratingPreview(true);
    try {
      const preview = await generatePreviewFromRaw(rawText);
      setPreviewName(preview.name);
      setPreviewDescription(preview.description);
      setPreviewBullets(preview.bulletPoints);
      setPreviewGenerated(true);
      setStep(2);
      onToast('Previsualizacion generada. Revisa y ajusta lo necesario.');
    } catch {
      onToast('No fue posible traducir automaticamente todo el contenido. Ajusta manualmente.');
      const fallback = await generatePreviewFromRaw(rawText);
      setPreviewName(fallback.name);
      setPreviewDescription(fallback.description);
      setPreviewBullets(fallback.bulletPoints);
      setPreviewGenerated(true);
      setStep(2);
    } finally {
      setGeneratingPreview(false);
    }
  }

  function resetAll() {
    setStep(1);
    setRawText('');
    setOriginalUsdInput('');
    setOriginalCrcInput('');
    setExchangeRate(defaultExchangeRate);
    setCurrencyMode('usd');
    setLastEditedCurrency('usd');
    setOriginalImageUrlsInput('');
    setMarginPercent(30);
    setEstimatedWeightKgInput('');
    setCategorySlug(DEFAULT_CATEGORY_SLUG);
    setVariantGroups([]);
    setPreviewGenerated(false);
    setPreviewName('');
    setPreviewDescription('');
    setPreviewBullets([]);
    setImageFile(null);
    setImagePreviewUrl(null);
    setLogistics(initialLogistics);
    setPreorderEta('15-22 dias');
    setImageUrlChecks([]);
    setError(null);
  }

  async function handleTestImageUrls() {
    if (originalImageUrls.length === 0) {
      onToast('No hay URLs para testear.');
      return;
    }
    setTestingImageUrls(true);
    const results = await validateImageUrls(originalImageUrls);
    setImageUrlChecks(results);
    const ok = results.filter((item) => item.ok).length;
    const failed = results.length - ok;
    onToast(`Test de URLs completado: ${ok} OK, ${failed} con error.`);
    setTestingImageUrls(false);
  }

  function handleAddImageUrlLine() {
    const candidate = window.prompt('Pega la URL de imagen a agregar:');
    if (!candidate) return;
    const next = [...parseImageUrls(originalImageUrlsInput), candidate.trim()];
    setImageUrlsWithLimit(next.join('\n'));
  }

  function handleAddManualImageUrl() {
    const candidate = manualImageUrlInput.trim();
    if (!candidate) {
      onToast('Pega una URL válida para agregar.');
      return;
    }
    const next = [...parseImageUrls(originalImageUrlsInput), candidate];
    setImageUrlsWithLimit(next.join('\n'));
    setManualImageUrlInput('');
  }

  function handleRemoveInvalidImageUrls() {
    if (imageUrlChecks.length === 0) {
      onToast('Primero ejecuta "Testear URLs".');
      return;
    }

    const failed = new Set(
      imageUrlChecks.filter((item) => !item.ok).map((item) => item.url.trim()).filter(Boolean),
    );
    if (failed.size === 0) {
      onToast('No hay URLs inválidas para remover.');
      return;
    }

    const filtered = parseImageUrls(originalImageUrlsInput).filter((url) => !failed.has(url.trim()));
    setImageUrlsWithLimit(filtered.join('\n'));
    setImageUrlChecks((prev) => prev.filter((item) => item.ok));
    onToast(`Se removieron ${failed.size} URL(s) inválidas.`);
  }

  async function handleImportSupplierUrl() {
    const input = supplierUrl.trim();
    if (!input) {
      setError('Pega una URL de Amazon o Sephora para importar.');
      return;
    }

    setError(null);
    setImportingUrl(true);
    try {
      const parsed = await importProductFromUrl(input);
      const rawBlocks = [parsed.name, parsed.description].filter(Boolean);
      if (rawBlocks.length > 0) {
        setRawText(rawBlocks.join('\n\n'));
      }
      if (parsed.supplierCostUsd !== null && parsed.supplierCostUsd > 0) {
        setOriginalUsdInput(parsed.supplierCostUsd.toFixed(2));
        if (exchangeRate > 0) {
          setOriginalCrcInput(String(Math.round(parsed.supplierCostUsd * exchangeRate)));
        }
      }
      if (parsed.estimatedWeightKg !== null && parsed.estimatedWeightKg > 0) {
        setEstimatedWeightKgInput(parsed.estimatedWeightKg.toFixed(3));
      }
      const mergedImages = parseImageUrls(originalImageUrlsInput);
      (parsed.scrapedImageUrls || []).forEach((url) => {
        const clean = url.trim();
        if (clean && !mergedImages.includes(clean)) {
          mergedImages.push(clean);
        }
      });
      if (parsed.scrapedImageDataUrl && !mergedImages.includes(parsed.scrapedImageDataUrl)) {
        // Keep screenshot as fallback; prefer real source URLs as primary.
        mergedImages.push(parsed.scrapedImageDataUrl);
      }
      if (parsed.scrapedImageUrl) {
        const main = parsed.scrapedImageUrl.trim();
        if (main) {
          const withoutMain = mergedImages.filter((item) => item !== main);
          mergedImages.splice(0, mergedImages.length, main, ...withoutMain);
        }
      }
      setImageUrlsWithLimit(mergedImages.join('\n'));
      setPreviewGenerated(false);
      onToast('Importación lista. Revisa y luego genera la previsualización.');
    } catch (importError) {
      setError(`No se pudo importar la URL: ${(importError as Error).message}`);
    } finally {
      setImportingUrl(false);
    }
  }

  function handleUsdChange(value: string) {
    setLastEditedCurrency('usd');
    setOriginalUsdInput(value);
    const usd = Number.parseFloat(value);
    if (Number.isFinite(usd) && exchangeRate > 0) {
      setOriginalCrcInput(String(Math.round(usd * exchangeRate)));
    } else {
      setOriginalCrcInput('');
    }
  }

  function handleCrcChange(value: string) {
    setLastEditedCurrency('crc');
    setOriginalCrcInput(value);
    const crc = Number.parseFloat(value);
    if (Number.isFinite(crc) && exchangeRate > 0) {
      setOriginalUsdInput((crc / exchangeRate).toFixed(2));
    } else {
      setOriginalUsdInput('');
    }
  }

  useEffect(() => {
    if (exchangeRate <= 0) {
      return;
    }
    if (lastEditedCurrency === 'usd') {
      const usd = Number.parseFloat(originalUsdInput);
      if (Number.isFinite(usd)) {
        setOriginalCrcInput(String(Math.round(usd * exchangeRate)));
      }
    } else {
      const crc = Number.parseFloat(originalCrcInput);
      if (Number.isFinite(crc)) {
        setOriginalUsdInput((crc / exchangeRate).toFixed(2));
      }
    }
  }, [exchangeRate, lastEditedCurrency]);

  async function publishDraft() {
    setError(null);
    if (!previewGenerated) {
      setError('Debes generar la previsualizacion antes de publicar.');
      return;
    }
    if (!previewName.trim()) {
      setError('El nombre final es obligatorio.');
      return;
    }
    if (originalUsd === null || originalUsd <= 0) {
      setError('Ingresa un precio original USD valido.');
      return;
    }
    if (!imageFile && originalImageUrls.length === 0) {
      setError('Debes cargar al menos una imagen: URL original o archivo manual en Paso 3.');
      setStep(3);
      return;
    }

    const selectedVariants = variantGroups
      .map((group) => ({
        name: group.name.trim(),
        values: group.selectedValues,
      }))
      .filter((group) => group.name.length > 0 && group.values.length > 0);
    const parsedWeightKg = Number.parseFloat(estimatedWeightKgInput);
    const estimatedWeightKg =
      Number.isFinite(parsedWeightKg) && parsedWeightKg > 0 ? parsedWeightKg : null;

    const draft: ProductDraft = {
      name: previewName.trim(),
      description: previewDescription.trim(),
      bulletPoints: previewBullets.filter(Boolean),
      selectedVariants,
      categorySlug,
      supplierCostUsd: originalUsd,
      exchangeRate,
      marginPercent,
      estimatedWeightKg,
      logistics,
      preorderEta,
      imageFile,
      scrapedImageUrls: originalImageUrls,
    };

    await onSubmit(draft);
  }

  return (
    <section className="rounded-2xl border border-slate-700/60 bg-slate-900/80 p-6 shadow-2xl backdrop-blur md:p-8">
      <h2 className="text-xl font-semibold text-slate-100">Flujo de Pre-Edicion y Traduccion Magica</h2>
      <p className="mt-1 text-sm text-slate-400">Entrada -&gt; Previsualizacion -&gt; Publicacion</p>

      <div className="mt-6 overflow-x-auto">
        <div className="min-w-[350px] space-y-8">
          <div className="grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`min-h-11 rounded-lg px-4 py-3 text-sm font-semibold ${
                step === 1 ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Paso 1: Entrada
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={`min-h-11 rounded-lg px-4 py-3 text-sm font-semibold ${
                step === 2 ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Paso 2: Previsualizacion
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className={`min-h-11 rounded-lg px-4 py-3 text-sm font-semibold ${
                step === 3 ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Paso 3: Publicacion
            </button>
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-5">
            {step === 1 ? (
              <div className="space-y-4">
                <div className="mb-4 rounded-lg border border-slate-700 bg-slate-900/70 p-3">
                  <p className="mb-3 text-xs uppercase tracking-wide text-slate-400">Modo de entrada</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setEntryMode('scraper')}
                      className={`min-h-11 rounded-lg px-4 py-3 text-sm font-semibold ${
                        entryMode === 'scraper'
                          ? 'bg-amber-300 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Scraper
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryMode('manual')}
                      className={`min-h-11 rounded-lg px-4 py-3 text-sm font-semibold ${
                        entryMode === 'manual'
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                </div>

                {entryMode === 'scraper' ? (
                  <label className="mb-4 block">
                    <span className="mb-2 block text-sm text-slate-300">
                      URL Scraper (Amazon / Sephora / Victoria&apos;s Secret)
                    </span>
                    <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                      <input
                        type="url"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                        value={supplierUrl}
                        onChange={(event) => setSupplierUrl(event.target.value)}
                        placeholder="https://www.amazon.com/... o https://www.sephora.com/..."
                      />
                      <button
                        type="button"
                        onClick={() => void handleImportSupplierUrl()}
                        disabled={importingUrl}
                        className="min-h-11 rounded-lg bg-amber-300 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {importingUrl ? 'Importando...' : 'Importar URL'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSupplierUrl('')}
                        className="min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        Limpiar URL
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-slate-400">
                      Si falla el scraping, cambia a modo Manual y continúa sin bloquear publicación.
                    </p>
                  </label>
                ) : (
                  <div className="mb-4 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
                    Modo Manual activo: completa o corrige datos directamente.
                  </div>
                )}

                <label className="mb-4 block">
                  <span className="mb-2 block text-sm text-slate-300">
                    Datos en Bruto (Ingles/Raw) - Editable
                  </span>
                  <textarea
                    className="h-[200px] w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm leading-relaxed text-slate-100"
                    value={rawText}
                    onChange={(event) => setRawText(event.target.value)}
                    placeholder="Pega nombre, descripcion y caracteristicas desde la web original..."
                  />
                </label>

                <div className="mb-4 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Tipo de Cambio (CRC/USD)</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                      value={exchangeRate}
                      onChange={(event) => setExchangeRate(Number(event.target.value))}
                    />
                  </label>
                  <div className="block">
                    <span className="mb-2 block text-sm text-slate-300">Cambio Rapido de Moneda</span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrencyMode('usd')}
                        className={`min-h-10 rounded-lg px-3 py-2 text-xs font-semibold ${
                          currencyMode === 'usd'
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        USD -&gt; CRC
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrencyMode('crc')}
                        className={`min-h-10 rounded-lg px-3 py-2 text-xs font-semibold ${
                          currencyMode === 'crc'
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        CRC -&gt; USD
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mb-4 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Precio Original (USD)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className={`w-full rounded-lg border p-3 text-sm ${
                        currencyMode === 'usd'
                          ? 'border-cyan-400 bg-slate-950 text-slate-100 ring-1 ring-cyan-400/40'
                          : 'border-slate-700 bg-slate-950 text-slate-100'
                      }`}
                      value={originalUsdInput}
                      onChange={(event) => handleUsdChange(event.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Precio Original (CRC)</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className={`w-full rounded-lg border p-3 text-sm ${
                        currencyMode === 'crc'
                          ? 'border-cyan-400 bg-slate-950 text-slate-100 ring-1 ring-cyan-400/40'
                          : 'border-slate-700 bg-slate-950 text-slate-100'
                      }`}
                      value={originalCrcInput}
                      onChange={(event) => handleCrcChange(event.target.value)}
                    />
                  </label>
                </div>

                <div className="mb-4 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Margen (%)</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                      value={marginPercent}
                      onChange={(event) => setMarginPercent(Number(event.target.value))}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm text-slate-300">Peso Estimado (kg)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                      value={estimatedWeightKgInput}
                      onChange={(event) => setEstimatedWeightKgInput(event.target.value)}
                      placeholder="0.250"
                    />
                  </label>
                </div>

                <div className="mb-4 rounded-lg border border-cyan-500/35 bg-cyan-500/10 p-4">
                  <p className="text-xs uppercase tracking-wide text-cyan-200">Precio Final (con margen)</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-cyan-400/40 bg-slate-950/70 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-400">Final CRC</p>
                      <p className="mt-1 text-lg font-semibold text-cyan-200">
                        ₡{finalCrc.toLocaleString('es-CR')}
                      </p>
                    </div>
                    <div className="rounded-lg border border-cyan-400/40 bg-slate-950/70 p-3">
                      <p className="text-[11px] uppercase tracking-wide text-slate-400">Equivalente USD</p>
                      <p className="mt-1 text-lg font-semibold text-cyan-200">${finalUsd.toFixed(2)}</p>
                    </div>
                  </div>
                </div>

                <div className="mb-4">
                  <p className="mb-2 text-sm text-slate-300">Tipo de disponibilidad del artículo</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      className={`min-h-11 rounded-lg px-4 py-3 text-sm font-medium transition ${
                        logistics === 'local'
                          ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                      onClick={() => setLogistics('local')}
                    >
                      Artículo disponible
                    </button>
                    <button
                      type="button"
                      className={`min-h-11 rounded-lg px-4 py-3 text-sm font-medium transition ${
                        logistics === 'preorder'
                          ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-300'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                      onClick={() => setLogistics('preorder')}
                    >
                      Artículo por encargo
                    </button>
                  </div>
                </div>
                {logistics === 'preorder' ? (
                  <label className="mb-4 block">
                    <span className="mb-2 block text-sm text-slate-300">
                      Plazo estimado (artículo por encargo)
                    </span>
                    <input
                      type="text"
                      className="w-full rounded-lg border border-amber-400/50 bg-slate-950 p-3 text-sm text-amber-100"
                      value={preorderEta}
                      onChange={(event) => setPreorderEta(event.target.value)}
                      placeholder="Ej: 18-25 dias, llegada aprox primera semana de abril"
                    />
                  </label>
                ) : null}

                <label className="mb-4 block">
                  <span className="mb-2 block text-sm text-slate-300">
                    URLs de Imagen Original (Opcional)
                  </span>
                  <textarea
                    className="h-28 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                    placeholder="Una URL por linea o separadas por coma"
                    value={originalImageUrlsInput}
                    onChange={(event) => setImageUrlsWithLimit(event.target.value)}
                  />
                </label>
                <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto]">
                  <input
                    type="url"
                    value={manualImageUrlInput}
                    onChange={(event) => setManualImageUrlInput(event.target.value)}
                    placeholder="Adjuntar URL de imagen manualmente"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualImageUrl}
                    className="min-h-11 rounded-lg border border-cyan-400/60 bg-cyan-500/10 px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/20"
                  >
                    Adjuntar URL
                  </button>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-200">Variaciones (Opcional)</p>
                    <button
                      type="button"
                      onClick={addVariantGroup}
                      className="min-h-10 rounded-md bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                    >
                      + Agregar variacion
                    </button>
                  </div>
                  {variantGroups.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin variaciones. Puedes publicar igual.</p>
                  ) : (
                    <div className="space-y-4">
                      {variantGroups.map((group) => {
                        const options = parseOptions(group.valuesInput);
                        return (
                          <div
                            key={group.id}
                            className="relative z-0 rounded-lg border border-slate-700 bg-slate-950/60 p-4"
                          >
                            <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
                              <input
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                                placeholder="Nombre (ej: Talla, Color)"
                                value={group.name}
                                onChange={(event) =>
                                  updateVariantGroup(group.id, (current) => ({
                                    ...current,
                                    name: event.target.value,
                                  }))
                                }
                              />
                              <input
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                                placeholder="Valores separados por coma (ej: S, M, L)"
                                value={group.valuesInput}
                                onChange={(event) =>
                                  updateVariantGroup(group.id, (current) => ({
                                    ...current,
                                    valuesInput: event.target.value,
                                    selectedValues: current.selectedValues.filter((value) =>
                                      parseOptions(event.target.value).includes(value),
                                    ),
                                  }))
                                }
                              />
                              <button
                                type="button"
                                onClick={() => removeVariantGroup(group.id)}
                                className="min-h-10 rounded-lg border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 hover:bg-rose-500/20"
                              >
                                Quitar
                              </button>
                            </div>
                            {options.length > 0 ? (
                              <div className="flex flex-wrap gap-2">
                                {options.map((value) => (
                                  <label
                                    key={value}
                                    className={`inline-flex items-center rounded-lg border px-3 py-2 text-xs ${
                                      group.selectedValues.includes(value)
                                        ? 'border-cyan-400 bg-cyan-400/20 text-cyan-100'
                                        : 'border-slate-700 bg-slate-900 text-slate-300'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      className="mr-2"
                                      checked={group.selectedValues.includes(value)}
                                      onChange={() => toggleVariantValue(group.id, value)}
                                    />
                                    <span className="break-words">{value}</span>
                                  </label>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void generatePreview()}
                  disabled={generatingPreview}
                  className="min-h-11 w-full rounded-lg bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {generatingPreview ? 'Traduciendo...' : 'Previsualizar'}
                </button>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-4">
                {!previewGenerated ? (
                  <p className="text-sm text-slate-400">Genera primero la previsualizacion desde el Paso 1.</p>
                ) : (
                  <>
                    <div className="mb-4 rounded-lg border border-slate-700 bg-slate-900/70 p-4">
                      <p className="mb-2 text-xs uppercase tracking-wide text-slate-400">
                        Tomas Originales Detectadas ({originalImageUrls.length})
                      </p>
                      {originalImageUrls.length > 0 ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {originalImageUrls.map((url) => (
                            <img
                              key={`preview-${url}`}
                              src={toDisplayImageSrc(url)}
                              alt="Toma original"
                              className="h-48 w-full rounded-lg bg-slate-800 object-contain p-1"
                              onError={() =>
                                onToast(
                                  'Una URL de imagen no cargo en previsualizacion. Se intentara nuevamente al publicar.',
                                )
                              }
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-100">
                          El scraper no detectó imágenes. Adjunta URL manualmente aquí abajo.
                        </div>
                      )}
                      <label className="mt-4 block">
                        <span className="mb-2 block text-xs uppercase tracking-wide text-slate-400">
                          URLs de imágenes (Editable)
                        </span>
                        <div className="mb-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleTestImageUrls()}
                            disabled={testingImageUrls}
                            className="rounded-md border border-cyan-400/60 bg-cyan-500/10 px-2 py-1 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {testingImageUrls ? 'Testeando...' : 'Testear URLs'}
                          </button>
                          <button
                            type="button"
                            onClick={handleAddImageUrlLine}
                            className="rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                          >
                            + Agregar URL
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveInvalidImageUrls}
                            className="rounded-md border border-rose-400/50 bg-rose-500/10 px-2 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/20"
                          >
                            Quitar inválidas
                          </button>
                        </div>
                        <textarea
                          className="h-24 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                          value={originalImageUrlsInput}
                          onChange={(event) => setImageUrlsWithLimit(event.target.value)}
                          placeholder="Pega o corrige URLs manualmente (una por línea)"
                        />
                        <p className="mt-2 text-xs text-slate-400">
                          Puedes corregir aquí las URLs si el scraper trae una imagen inválida. Máximo {MAX_IMAGE_URLS}.
                        </p>
                      </label>
                    </div>

                    <label className="mb-4 block">
                      <span className="mb-2 block text-sm text-slate-300">Nombre final</span>
                      <input
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                        value={previewName}
                        onChange={(event) => setPreviewName(event.target.value)}
                      />
                    </label>
                    <label className="mb-4 block">
                      <span className="mb-2 block text-sm text-slate-300">Descripcion final</span>
                      <textarea
                        className="min-h-28 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm leading-relaxed text-slate-100"
                        value={previewDescription}
                        onChange={(event) => setPreviewDescription(event.target.value)}
                      />
                    </label>
                    <div className="mb-4">
                      <p className="mb-2 text-sm text-slate-300">Puntos clave</p>
                      <div className="space-y-2">
                        {previewBullets.length === 0 ? (
                          <p className="text-xs text-slate-400">No se detectaron puntos automaticamente.</p>
                        ) : (
                          previewBullets.map((item, index) => (
                            <input
                              key={`${item}-${index}`}
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                              value={item}
                              onChange={(event) => {
                                const next = [...previewBullets];
                                next[index] = event.target.value;
                                setPreviewBullets(next);
                              }}
                            />
                          ))
                        )}
                      </div>
                    </div>
                    <article className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
                      <p className="text-xs uppercase tracking-wide text-slate-400">Vista previa tienda</p>
                      <h3 className="mt-2 break-words text-base font-semibold text-slate-100">{previewName}</h3>
                      <p className="mt-2 text-sm leading-relaxed break-words text-slate-300">{previewDescription}</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-400">
                        {previewBullets.map((bullet) => (
                          <li key={bullet} className="break-words">
                            {bullet}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-lg font-semibold text-cyan-300">
                        ₡{finalCrc.toLocaleString('es-CR')}
                      </p>
                    </article>

                    <label className="mb-2 block">
                      <span className="mb-2 block text-sm text-slate-300">
                        Categoría de Landing (antes de publicar)
                      </span>
                      <select
                        value={categorySlug}
                        onChange={(event) => setCategorySlug(event.target.value as typeof categorySlug)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                      >
                        {CATEGORY_OPTIONS.map((category) => (
                          <option key={`preview-${category.slug}`} value={category.slug}>
                            {category.icon} {category.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={resetAll}
                        className="min-h-11 rounded-lg border border-rose-400/50 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-100 hover:bg-rose-500/20"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="min-h-11 rounded-lg border border-cyan-400/60 bg-cyan-500/10 px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/20"
                      >
                        Ir al Paso 3 (Publicacion)
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void publishDraft()}
                        className="min-h-11 rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {loading ? 'Publicando...' : 'Publicar Ahora'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {step === 3 ? (
              <div className="space-y-4">
                <label className="mb-4 block">
                  <span className="mb-2 block text-sm text-slate-300">Imagen final (Canva/IA)</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    className={`w-full rounded-lg border p-3 text-sm ${
                      imageFile || originalImageUrls.length > 0
                        ? 'border-slate-700 bg-slate-950 text-slate-300'
                        : 'border-rose-500 bg-rose-500/10 text-rose-200'
                    }`}
                    onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                {!imageFile && originalImageUrls.length > 0 ? (
                  <p className="mb-3 text-xs text-emerald-300">
                    Publicacion habilitada con {originalImageUrls.length} URL(s) de imagen original.
                  </p>
                ) : null}
                {originalImageUrls.length > 0 ? (
                  <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs uppercase tracking-wide text-slate-400">
                        Imagenes Originales por URL
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleTestImageUrls()}
                        disabled={testingImageUrls}
                        className="rounded-md border border-cyan-400/60 bg-cyan-500/10 px-2 py-1 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {testingImageUrls ? 'Testeando...' : 'Testear URLs'}
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {originalImageUrls.map((url) => (
                        <img
                          key={url}
                          src={toDisplayImageSrc(url)}
                          alt="Imagen original URL"
                          className="h-48 w-full rounded-lg bg-slate-800 object-contain p-1"
                          onError={() => onToast('Una URL de imagen no cargo correctamente.')}
                        />
                      ))}
                    </div>
                    {imageUrlChecks.length > 0 ? (
                      <div className="mt-3 space-y-2">
                        {imageUrlChecks.map((check) => (
                          <div
                            key={`check-${check.url}`}
                            className={`rounded-md border px-3 py-2 text-xs ${
                              check.ok
                                ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-100'
                                : 'border-rose-400/50 bg-rose-500/10 text-rose-100'
                            }`}
                          >
                            <p className="truncate">{check.url}</p>
                            <p className="mt-1">
                              {check.ok
                                ? `OK (${check.status})`
                                : `Error (${check.status || '-'}) - ${check.message}`}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div
                  className="rounded-lg border border-dashed border-cyan-500/50 bg-slate-900/70 p-4 text-sm text-slate-300"
                  tabIndex={0}
                  onPaste={handleImagePaste}
                >
                  <p className="font-semibold text-cyan-200">Pegar imagen desde portapapeles</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Haz click aqui y presiona Ctrl+V para pegar imagen copiada.
                  </p>
                </div>
                {imagePreviewUrl ? (
                  <img src={imagePreviewUrl} alt="Preview" className="max-h-56 w-full rounded-lg object-contain" />
                ) : null}

                <div className="mb-4">
                  <label className="mb-4 block">
                    <span className="mb-2 block text-sm text-slate-300">Categoria oficial</span>
                    <select
                      value={categorySlug}
                      onChange={(event) => setCategorySlug(event.target.value as typeof categorySlug)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100"
                    >
                      {CATEGORY_OPTIONS.map((category) => (
                        <option key={category.slug} value={category.slug}>
                          {category.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-4 text-sm text-slate-300">
                  <p>Tipo de cambio fijo: ₡{exchangeRate}</p>
                  <p>Estado de publicacion: Draft</p>
                  <p>
                    Entrega estimada:{' '}
                    {logistics === 'preorder' ? preorderEta || '15-22 dias' : '1-2 dias'}
                  </p>
                  <p className="mt-1 text-cyan-300">Precio final: ₡{finalCrc.toLocaleString('es-CR')}</p>
                  <p className="text-slate-400">Equivalente aprox: ${finalUsd.toFixed(2)} USD</p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={resetAll}
                    className="min-h-11 rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Limpiar Formulario
                  </button>
                  <button
                    type="button"
                    disabled={!previewGenerated || loading}
                    onClick={() => void publishDraft()}
                    className="min-h-11 rounded-lg bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading
                      ? originalImageUrls.length > 0
                        ? 'Transfiriendo imagen...'
                        : 'Publicando...'
                      : 'Publicar en Tienda'}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
    </section>
  );
}
