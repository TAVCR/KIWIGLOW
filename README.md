# KiwiGlow Agent Dashboard

Dashboard en React + Vite para gestion agéntica de WooCommerce:

- Upload manual de imagen (`.jpg/.png`) a `/wp-json/wp/v2/media`
- Creacion de producto con `image id` vinculado
- Precio dinamico: `Costo * (1 + Margen%)`
- Selector logistica:
  - `En Costa Rica` => `instock`, categoria `Entrega Inmediata`, `1-2 dias`
  - `Bajo Pedido` => `onbackorder`, categoria `Encargo Internacional`, `15-22 dias`
- Inventario actual con boton `Trash` para eliminar en un clic

## Arranque

1. Instala dependencias:

```bash
npm install
```

2. Crea `.env.local` usando `.env.example`.
   `WP_MEDIA_USERNAME` debe ser un usuario real de WordPress con permiso para subir media.

3. Ejecuta:

```bash
npm run dev
```

## Notas de autenticacion

- El frontend llama a `/api/wc/*` y `/api/wp/*`.
- `vite.config.ts` inyecta headers `Authorization` via proxy del servidor de desarrollo.
- WooCommerce usa `Consumer Key + Consumer Secret`.
- Media usa `WP_MEDIA_USERNAME + WP_APP_PASSWORD` (App Password de WordPress).
