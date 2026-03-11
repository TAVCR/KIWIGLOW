import type { ProductCategorySlug } from '../types';

export type CategoryOption = {
  slug: ProductCategorySlug;
  name: string;
  label: string;
  icon: string;
};

export const CATEGORY_OPTIONS: CategoryOption[] = [
  { slug: 'cosmeticos', name: 'Cosméticos', label: 'Cosméticos', icon: '✨' },
  { slug: 'perfumeria-damas', name: 'Perfumería Damas', label: 'Perfumería Damas', icon: '🌸' },
  {
    slug: 'perfumeria-caballeros',
    name: 'Perfumería Caballeros',
    label: 'Perfumería Caballeros',
    icon: '👔',
  },
  { slug: 'ropa-dama', name: 'Ropa Dama', label: 'Ropa Dama', icon: '👗' },
  { slug: 'ropa-caballero', name: 'Ropa Caballero', label: 'Ropa Caballero', icon: '👔' },
  {
    slug: 'zapatos-deportivos',
    name: 'Zapatos Deportivos',
    label: 'Zapatos Deportivos',
    icon: '👟',
  },
  { slug: 'bolsos', name: 'Bolsos', label: 'Bolsos', icon: '👜' },
  { slug: 'accesorios', name: 'Accesorios', label: 'Accesorios', icon: '📿' },
  { slug: 'juguetes', name: 'Juguetes', label: 'Juguetes', icon: '🧸' },
  { slug: 'kits-regalos', name: 'Kits & Regalos', label: 'Kits & Regalos', icon: '🎁' },
];

export const DEFAULT_CATEGORY_SLUG: ProductCategorySlug = 'cosmeticos';

export function findCategoryBySlug(slug: string): CategoryOption | undefined {
  return CATEGORY_OPTIONS.find((category) => category.slug === slug);
}
