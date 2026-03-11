import { useEffect, useState } from 'react';
import {
  checkWordPressHandshake,
  checkWooHandshake,
  createProduct,
  deleteProduct,
  fetchProducts,
  type HandshakeState,
} from './lib/api';
import { InventoryList } from './components/InventoryList';
import { QuickProductForm } from './components/QuickProductForm';
import { StorePreviewModal } from './components/StorePreviewModal';
import type { ProductDraft, WooProduct } from './types';

type Toast = { id: number; message: string };

function App() {
  const [products, setProducts] = useState<WooProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [status, setStatus] = useState<string>('');
  const [fatalError, setFatalError] = useState<string>('');
  const [handshakeState, setHandshakeState] = useState<HandshakeState>('checking');
  const [handshakeMessage, setHandshakeMessage] = useState('Verificando conexion...');
  const [wpHandshakeMessage, setWpHandshakeMessage] = useState('Pendiente');
  const [wooHandshakeMessage, setWooHandshakeMessage] = useState('Pendiente');
  const [wooHandshakeState, setWooHandshakeState] = useState<HandshakeState>('checking');
  const [testingCredentials, setTestingCredentials] = useState(false);
  const [lastCredentialCheckAt, setLastCredentialCheckAt] = useState<string>('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [wpFailStreak, setWpFailStreak] = useState(0);
  const [wooFailStreak, setWooFailStreak] = useState(0);
  const [previewPrimaryUrl, setPreviewPrimaryUrl] = useState('');
  const [previewSecondaryUrl, setPreviewSecondaryUrl] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  function pushToast(message: string) {
    const toast = { id: Date.now(), message };
    setToasts((prev) => [toast, ...prev].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== toast.id));
    }, 5000);
  }

  async function reloadProducts() {
    setLoadingProducts(true);
    try {
      const data = await fetchProducts();
      setProducts(data);
      setStatus('');
      setFatalError('');
    } catch (error) {
      setFatalError(`Error cargando inventario: ${(error as Error).message}`);
    } finally {
      setLoadingProducts(false);
    }
  }

  useEffect(() => {
    void reloadProducts();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function verifyHandshake() {
      if (!cancelled) {
        await runCredentialCheck(true);
      }
    }

    void verifyHandshake();
    const interval = setInterval(() => void verifyHandshake(), 45000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const handshakeColorClass =
    handshakeState === 'active'
      ? 'bg-emerald-400'
      : handshakeState === 'checking'
        ? 'bg-amber-300'
        : 'bg-rose-500';

  const wooColorClass =
    wooHandshakeState === 'active'
      ? 'bg-emerald-400'
      : wooHandshakeState === 'checking'
        ? 'bg-amber-300'
        : 'bg-rose-500';

  async function runCredentialCheck(background = false) {
    if (!background) {
      setTestingCredentials(true);
      setHandshakeState('checking');
      setWooHandshakeState('checking');
      setHandshakeMessage('Verificando conexion...');
      setWpHandshakeMessage('Verificando...');
      setWooHandshakeMessage('Verificando...');
    }

    const [wp, woo] = await Promise.all([checkWordPressHandshake(), checkWooHandshake()]);

    const wpLocalDrop = wp.message.includes('Proxy local caido');
    if (wp.state === 'active') {
      setWpFailStreak(0);
      setHandshakeState('active');
      setHandshakeMessage(wp.message);
      setWpHandshakeMessage(wp.message);
    } else if (wpLocalDrop && handshakeState === 'active' && wpFailStreak < 2) {
      setWpFailStreak((prev) => prev + 1);
      setHandshakeState('active');
      setHandshakeMessage('Conexion local intermitente, reintentando...');
      setWpHandshakeMessage('Conexion local intermitente, reintentando...');
    } else {
      setWpFailStreak((prev) => prev + 1);
      setHandshakeState(wp.state);
      setHandshakeMessage(wp.message);
      setWpHandshakeMessage(wp.message);
    }

    const wooLocalDrop = woo.message.includes('Proxy local caido');
    if (woo.state === 'active') {
      setWooFailStreak(0);
      setWooHandshakeState('active');
      setWooHandshakeMessage(woo.message);
    } else if (wooLocalDrop && wooHandshakeState === 'active' && wooFailStreak < 2) {
      setWooFailStreak((prev) => prev + 1);
      setWooHandshakeState('active');
      setWooHandshakeMessage('Conexion local intermitente, reintentando...');
    } else {
      setWooFailStreak((prev) => prev + 1);
      setWooHandshakeState(woo.state);
      setWooHandshakeMessage(woo.message);
    }

    setLastCredentialCheckAt(new Date().toLocaleString());
    if (!background) {
      setTestingCredentials(false);
    }
  }

  async function handleCreate(draft: ProductDraft) {
    setCreating(true);
    setStatus('');
    try {
      const created = await createProduct(draft, {
        onStatus: (message) => setStatus(message),
      });
      setProducts((prev) => [created, ...prev]);
      setStatus(`Producto creado: ${created.name}`);
      const directUrls = buildProductDirectUrls(created.id, created.permalink);
      setPreviewPrimaryUrl(directUrls.primary);
      setPreviewSecondaryUrl(directUrls.secondary);
      setPreviewTitle(created.name);
      setPreviewOpen(true);
      if (!created.permalink) {
        pushToast('Producto publicado sin permalink: usando apertura por ID como respaldo.');
      }
    } catch (error) {
      setStatus(`No se pudo crear el producto: ${(error as Error).message}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(productId: number) {
    setDeletingId(productId);
    setStatus('');
    try {
      await deleteProduct(productId);
      setProducts((prev) => prev.filter((item) => item.id !== productId));
      setStatus('Producto eliminado correctamente.');
    } catch (error) {
      setStatus(`No se pudo eliminar: ${(error as Error).message}`);
    } finally {
      setDeletingId(null);
    }
  }

  function handlePreviewProduct(product: WooProduct) {
    const directUrls = buildProductDirectUrls(product.id, product.permalink);
    setPreviewPrimaryUrl(directUrls.primary);
    setPreviewSecondaryUrl(directUrls.secondary);
    setPreviewTitle(product.name);
    setPreviewOpen(true);
  }

  function resolveSiteOrigin(permalink?: string): string {
    if (permalink) {
      try {
        return new URL(permalink).origin;
      } catch {
        // fall through
      }
    }
    try {
      const envUrl = import.meta.env.VITE_WP_URL as string | undefined;
      if (envUrl) {
        return new URL(envUrl).origin;
      }
    } catch {
      // use hardcoded production fallback
    }
    return 'https://kiwiglowcr.com';
  }

  function buildProductDirectUrls(productId: number, permalink?: string): { primary: string; secondary: string } {
    const origin = resolveSiteOrigin(permalink);
    const primary = permalink || `${origin}/?p=${productId}`;
    const secondary = permalink ? '' : `${origin}/?post_type=product&p=${productId}`;
    return { primary, secondary };
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_#0f172a_0%,_#020617_55%,_#010312_100%)] p-4 text-slate-100 md:p-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 rounded-2xl border border-slate-700/60 bg-slate-900/70 p-5 shadow-2xl backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-cyan-300">KiwiGlow CR</p>
              <h1 className="mt-2 text-3xl font-bold md:text-4xl">Control Center E-commerce</h1>
              <p className="mt-2 text-sm text-slate-400">
                WooCommerce + Media Upload + Pricing Inteligente para Stock Local y Bajo Pedido.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
              <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2">
                <p className="text-slate-400">Total productos</p>
                <p className="mt-1 text-lg font-semibold text-cyan-300">{products.length}</p>
              </div>
              <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2">
                <p className="text-slate-400">Estado</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <span className={`h-2.5 w-2.5 rounded-full ${handshakeColorClass}`} />
                  {handshakeState === 'active'
                    ? 'Handshake activo'
                    : handshakeState === 'checking'
                      ? 'Verificando'
                      : 'Error de handshake'}
                </p>
                <p className="mt-1 text-xs text-slate-400">{handshakeMessage}</p>
              </div>
            </div>
          </div>
        </header>

        {status ? (
          <div className="mb-4 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-100">
            {status}
          </div>
        ) : null}

        {fatalError ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
            <span>{fatalError}</span>
            <button
              type="button"
              onClick={() => void reloadProducts()}
              className="rounded-md bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              Reintentar
            </button>
          </div>
        ) : null}

        <div className="mb-4 rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-100">Diagnostico de Conectividad</p>
              <p className="text-xs text-slate-400">
                Test de handshake WordPress y validacion WooCommerce por separado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runCredentialCheck()}
              disabled={testingCredentials}
              className="rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {testingCredentials ? 'Probando...' : 'Test Connection'}
            </button>
          </div>

          <div className="mt-3 grid gap-2 md:grid-cols-2">
            <div className="rounded-lg border border-slate-700 bg-slate-950/70 p-3">
              <p className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <span className={`h-2.5 w-2.5 rounded-full ${handshakeColorClass}`} />
                WordPress
              </p>
              <p className="mt-1 text-sm text-slate-100">{wpHandshakeMessage}</p>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/70 p-3">
              <p className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <span className={`h-2.5 w-2.5 rounded-full ${wooColorClass}`} />
                WooCommerce
              </p>
              <p className="mt-1 text-sm text-slate-100">{wooHandshakeMessage}</p>
            </div>
          </div>
          {lastCredentialCheckAt ? (
            <p className="mt-2 text-xs text-slate-500">Ultimo test: {lastCredentialCheckAt}</p>
          ) : null}
        </div>

        <div className="space-y-4">
          <QuickProductForm loading={creating} onSubmit={handleCreate} onToast={pushToast} />
          {loadingProducts ? (
            <section className="rounded-2xl border border-slate-700/60 bg-slate-900/80 p-5 text-sm text-slate-300">
              Cargando inventario...
            </section>
          ) : (
            <InventoryList
              products={products}
              deletingId={deletingId}
              onDelete={handleDelete}
              onPreview={handlePreviewProduct}
            />
          )}
        </div>
      </div>

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 space-y-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto max-w-md rounded-lg border border-amber-400/40 bg-slate-950/90 px-4 py-3 text-sm text-amber-100 shadow-xl backdrop-blur"
          >
            {toast.message}
          </div>
        ))}
      </div>

      <StorePreviewModal
        isOpen={previewOpen}
        primaryUrl={previewPrimaryUrl}
        secondaryUrl={previewSecondaryUrl}
        title={previewTitle}
        onClose={() => setPreviewOpen(false)}
      />
    </main>
  );
}

export default App;
