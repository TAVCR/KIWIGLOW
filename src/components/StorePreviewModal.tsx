
type StorePreviewModalProps = {
  isOpen: boolean;
  primaryUrl: string;
  secondaryUrl: string;
  title: string;
  onClose: () => void;
};

export function StorePreviewModal({ isOpen, primaryUrl, secondaryUrl, title, onClose }: StorePreviewModalProps) {
  if (!isOpen) {
    return null;
  }
  const localMode = (import.meta.env.VITE_PUBLISH_MODE as string | undefined)?.toLowerCase() === 'local';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-700 px-4 py-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-cyan-300">Publicacion Lista</p>
            <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            Cerrar
          </button>
        </div>

        <div className="space-y-4 p-5">
          {localMode ? (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-sm text-emerald-100">
              Modo local activo: apertura directa del producto en localhost.
            </div>
          ) : (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm text-amber-100">
              Vista embebida deshabilitada: el host devuelve 404 inconsistentes en iframe. Usa apertura directa del producto.
            </div>
          )}

          <div className={`grid gap-3 ${secondaryUrl && secondaryUrl !== primaryUrl ? 'sm:grid-cols-2' : 'sm:grid-cols-1'}`}>
            <a
              href={primaryUrl}
              target="_blank"
              rel="noreferrer"
              className="block rounded-xl border border-cyan-400/60 bg-cyan-500/20 px-5 py-4 text-center text-lg font-bold text-cyan-100 hover:bg-cyan-500/30"
            >
              Abrir producto (permalink)
            </a>
            {secondaryUrl && secondaryUrl !== primaryUrl ? (
              <a
                href={secondaryUrl}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl border border-slate-500/60 bg-slate-700/30 px-5 py-4 text-center text-lg font-bold text-slate-100 hover:bg-slate-700/50"
              >
                Abrir enlace alterno (ID)
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
