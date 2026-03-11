import type { WooProduct } from '../types';

type InventoryListProps = {
  products: WooProduct[];
  deletingId: number | null;
  onDelete: (productId: number) => Promise<void>;
  onPreview: (product: WooProduct) => void;
};

function stockTag(stockStatus: string) {
  if (stockStatus === 'instock') return 'Inmediato';
  if (stockStatus === 'onbackorder') return 'Bajo Pedido';
  return stockStatus;
}

export function InventoryList({ products, deletingId, onDelete, onPreview }: InventoryListProps) {
  return (
    <section className="rounded-2xl border border-slate-700/60 bg-slate-900/80 p-5 shadow-2xl backdrop-blur">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-100">Ultimos Publicados</h2>
        <span className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300">
          {products.length} productos
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full overflow-hidden rounded-xl border border-slate-700 text-left text-sm">
          <thead className="bg-slate-950/80 text-xs uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-3 py-2">Imagen</th>
              <th className="px-3 py-2">Producto</th>
              <th className="px-3 py-2">Precio</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2 text-right">Accion</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id} className="border-t border-slate-800 bg-slate-950/60">
                <td className="px-3 py-2">
                  <img
                    src={product.images[0]?.src || 'https://placehold.co/80x80/0f172a/475569?text=No+Img'}
                    alt={product.name}
                    className="h-12 w-12 rounded-lg object-cover"
                    loading="lazy"
                  />
                </td>
                <td className="max-w-52 truncate px-3 py-2 font-semibold text-slate-100">{product.name}</td>
                <td className="px-3 py-2 text-cyan-300">${Number(product.regular_price || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-slate-300">{stockTag(product.stock_status)}</td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    title="Vista previa"
                    onClick={() => onPreview(product)}
                    className="mr-2 rounded-lg border border-cyan-400/60 bg-cyan-500/10 px-2 py-1.5 text-cyan-200 transition hover:bg-cyan-500/20"
                  >
                    👁️
                  </button>
                  <button
                    type="button"
                    title="Eliminar producto"
                    onClick={() => void onDelete(product.id)}
                    disabled={deletingId === product.id}
                    className="rounded-lg border border-rose-500/60 bg-rose-500/10 px-2 py-1.5 text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deletingId === product.id ? '...' : 'Borrar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {products.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
          No hay productos publicados para mostrar.
        </div>
      ) : null}
    </section>
  );
}
