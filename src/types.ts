export type LogisticsMode = 'local' | 'preorder';
export type ProductCategorySlug =
  | 'cosmeticos'
  | 'perfumeria-damas'
  | 'perfumeria-caballeros'
  | 'ropa-dama'
  | 'ropa-caballero'
  | 'zapatos-deportivos'
  | 'bolsos'
  | 'accesorios'
  | 'juguetes'
  | 'kits-regalos';

export interface ProductDraft {
  name: string;
  description: string;
  bulletPoints: string[];
  selectedVariants: Array<{ name: string; values: string[] }>;
  categorySlug: ProductCategorySlug;
  supplierCostUsd: number | null;
  exchangeRate: number;
  marginPercent: number;
  estimatedWeightKg: number | null;
  logistics: LogisticsMode;
  preorderEta: string;
  imageFile: File | null;
  scrapedImageUrls: string[];
}

export interface WooProduct {
  id: number;
  name: string;
  description?: string;
  regular_price: string;
  stock_status: string;
  permalink?: string;
  categories: Array<{ id: number; name: string; slug: string }>;
  images: Array<{ src: string }>;
}
