import { useEffect, useMemo, useRef, useState } from 'react';
import { ensureOfficialCategories, fetchStorefrontProducts } from '../lib/api';
import { CATEGORY_OPTIONS } from '../lib/categories';
import type { ProductCategorySlug, WooProduct } from '../types';

const DEFAULT_WA_NUMBER = '50600000000';
const CONTACT_EMAIL = 'kiwiglowcr@gmail.com';
const APP_BASE = (import.meta as any).env?.BASE_URL || '/';
const withBase = (path: string) => `${APP_BASE}${path.replace(/^\/+/, '')}`;
const HERO_IMAGES = [
  withBase('/cosma-model.jpeg'),
  withBase('/hero-rotator/hero-fashion.jpeg'),
  withBase('/hero-rotator/hero-fitness.png'),
  withBase('/hero-rotator/hero-lifestyle.png'),
];
const HERO_SWITCH_MS = 7800;
const HERO_TRANSITION_MS = 2200;
const BRAND_LOGOS = [
  { src: withBase('/brand-logos/adidas.png'), alt: 'Adidas' },
  { src: withBase('/brand-logos/amazon.png'), alt: 'Amazon' },
  { src: withBase('/brand-logos/columbia.png'), alt: 'Columbia' },
  { src: withBase('/brand-logos/crocs.png'), alt: 'Crocs' },
  { src: withBase('/brand-logos/disney.png'), alt: 'Disney' },
  { src: withBase('/brand-logos/gucci.png'), alt: 'Gucci' },
  { src: withBase('/brand-logos/hm.png'), alt: 'H&M' },
  { src: withBase('/brand-logos/lacoste.png'), alt: 'Lacoste' },
  { src: withBase('/brand-logos/macys.png'), alt: "Macy's" },
  { src: withBase('/brand-logos/nb.png'), alt: 'New Balance' },
  { src: withBase('/brand-logos/oakley.png'), alt: 'Oakley' },
  { src: withBase('/brand-logos/puma.png'), alt: 'Puma' },
  { src: withBase('/brand-logos/sephora.png'), alt: 'Sephora' },
  { src: withBase('/brand-logos/target.png'), alt: 'Target' },
  { src: withBase('/brand-logos/calvin.png'), alt: 'Calvin Klein' },
  { src: withBase('/brand-logos/bath.png'), alt: 'Bath & Body Works' },
  { src: withBase('/brand-logos/tarjeta-kiwi.png'), alt: 'Tarjeta Kiwi' },
  { src: withBase('/brand-logos/victoria.png'), alt: "Victoria's Secret" },
];

type CategoryFilter = 'all' | ProductCategorySlug;
type CategoryCarouselItem = { slug: CategoryFilter; label: string };

/* ─── Helpers ──────────────────────────────────────────────── */

function formatCrc(value: string): string {
  const amount = Number(value || 0);
  return new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency: 'CRC',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function stockLabel(s: string) { return s === 'instock' ? 'Stock en CR' : 'Bajo Pedido'; }
function stockBadgeClass(s: string) { return s === 'instock' ? 'badge-instock' : 'badge-preorder'; }
function getWaNumber() { return (import.meta as any).env?.VITE_WHATSAPP_NUMBER || DEFAULT_WA_NUMBER; }
function buildWhatsAppLink(product: WooProduct) {
  return `https://wa.me/${getWaNumber()}?text=${encodeURIComponent(`Hola, quiero este: ${product.name}`)}`;
}
function buildFloatingWaLink() {
  return `https://wa.me/${getWaNumber()}?text=${encodeURIComponent('Hola KiwiGlow, quiero asesoría para elegir productos.')}`;
}
function buildEmailLink() {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Consulta KiwiGlow CR')}`;
}
function logoSizeClass(alt: string, mobile = false): string {
  const normalized = alt.toLowerCase();
  const isVictoria = normalized.includes('victoria');
  const isWordmarkSmall =
    normalized.includes('sephora') ||
    normalized.includes('macy') ||
    normalized.includes('gucci');
  const isDouble =
    normalized.includes('adidas') ||
    normalized.includes('target') ||
    normalized.includes('columbia') ||
    normalized.includes('disney') ||
    normalized.includes('amazon') ||
    normalized.includes('calvin');
  const isNb = normalized.includes('new balance');
  const isPuma = normalized.includes('puma');
  const isOakley = normalized.includes('oakley');
  const isBath = normalized.includes('bath');
  const isCrocs = normalized.includes('crocs');
  const isOnePointFive =
    normalized.includes('h&m') ||
    normalized.includes('bath') ||
    normalized.includes('tarjeta kiwi') ||
    normalized.includes('kiwiglow');
  if (mobile) {
    if (isWordmarkSmall) return 'h-20';
    if (isVictoria) return 'h-[3.6rem]';
    if (isBath) return 'h-24';
    if (isNb) return 'h-[2.52rem]';
    if (isPuma) return 'h-[2.6rem]';
    if (isOakley) return 'h-[5.6rem]';
    if (isDouble) return 'h-16';
    if (isCrocs) return 'h-[3.6rem]';
    if (isOnePointFive) return 'h-12';
    return 'h-8';
  }
  if (isVictoria) return 'h-[4.5rem]';
  if (isBath) return 'h-30';
  if (isNb) return 'h-[3.15rem]';
  if (isPuma) return 'h-[3.25rem]';
  if (isOakley) return 'h-28';
  if (isWordmarkSmall) return 'h-24';
  if (isCrocs) return 'h-[4.5rem]';
  if (isOnePointFive) return 'h-[3.75rem]';
  return isDouble ? 'h-20' : 'h-10';
}
function productHasCategory(p: WooProduct, slug: ProductCategorySlug) {
  return p.categories?.some((c) => c.slug === slug) ?? false;
}
function cleanText(v: string) {
  return v.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}
function isUrlLike(v: string) {
  const t = v.trim();
  return /^(https?:\/\/|www\.)/i.test(t) || /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(t);
}
function truncate(v: string, max = 120) {
  return v.length <= max ? v : `${v.slice(0, max - 1).trimEnd()}…`;
}
function resolveProductCopy(p: WooProduct) {
  const cn = cleanText(p.name || '');
  const cd = cleanText(p.description || '');
  const title =
    cn && !isUrlLike(cn) ? truncate(cn, 100)
    : cd && !isUrlLike(cd) ? truncate(cd, 100)
    : 'Producto importado';
  const description = cd && !isUrlLike(cd) && cd !== title ? truncate(cd, 130) : '';
  const fullDescription = cd && !isUrlLike(cd) ? cd : '';
  return { title, description, fullDescription };
}

/* ─── Icons ─────────────────────────────────────────────────── */
function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current">
      <path d="M19.05 4.94A9.9 9.9 0 0 0 12.03 2 10 10 0 0 0 3.4 17.07L2 22l5.05-1.32A10 10 0 1 0 19.05 4.94Zm-7.02 15.32a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-2.99.78.8-2.91-.2-.3a8.18 8.18 0 0 1 1.27-10.35 8.17 8.17 0 0 1 13.95 5.8c0 4.5-3.67 8.16-8.18 8.16Zm4.48-6.1c-.24-.12-1.42-.7-1.64-.77-.22-.08-.38-.12-.54.12-.16.24-.62.77-.76.92-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.92-1.17-.71-.63-1.19-1.4-1.33-1.64-.14-.24-.01-.37.1-.5.1-.1.24-.27.36-.4.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.2-.48-.4-.42-.54-.42h-.46c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2 0 1.18.86 2.32.98 2.48.12.16 1.68 2.56 4.08 3.6.57.25 1.02.4 1.37.5.58.18 1.1.15 1.52.09.46-.07 1.42-.58 1.62-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28Z" />
    </svg>
  );
}

function EmailIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 fill-current">
      <path d="M3 6.75A2.75 2.75 0 0 1 5.75 4h12.5A2.75 2.75 0 0 1 21 6.75v10.5A2.75 2.75 0 0 1 18.25 20H5.75A2.75 2.75 0 0 1 3 17.25V6.75Zm2.2-.25 6.8 5.12 6.8-5.12H5.2Zm13.3 2.5-6.05 4.56a.75.75 0 0 1-.9 0L5.5 9v8.25c0 .41.34.75.75.75h11.5c.41 0 .75-.34.75-.75V9Z" />
    </svg>
  );
}

/* ─── Skeleton ──────────────────────────────────────────────── */
function SkeletonGrid({ visible }: { visible: boolean }) {
  return (
    <section className={`grid grid-cols-2 gap-4 transition-opacity duration-700 md:grid-cols-4 ${visible ? 'opacity-100' : 'opacity-30'}`}>
      {Array.from({ length: 8 }).map((_, i) => (
        <article key={`sk-${i}`} className="card-ivory overflow-hidden rounded-2xl p-3">
          <div className="skeleton-light aspect-[4/5] w-full rounded-xl" />
          <div className="mt-4 h-4 w-full rounded-full skeleton-light" />
          <div className="mt-2 h-4 w-2/3 rounded-full skeleton-light" />
          <div className="mt-4 h-10 w-full rounded-xl skeleton-light" />
        </article>
      ))}
    </section>
  );
}

/* ─── Empty shelf ───────────────────────────────────────────── */
function EmptyShelf() {
  return (
    <section className="card-ivory rounded-2xl p-12 text-center">
      <p className="font-display text-2xl" style={{ color: 'var(--text-ink)' }}>
        Explora esta categoría pronto
      </p>
      <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)' }}>
        Estamos preparando nuevas piezas para esta colección.
      </p>
    </section>
  );
}

/* ─── Product Card ──────────────────────────────────────────── */
function ProductCard({ product, index }: { product: WooProduct; index: number }) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const images = product.images?.filter((i) => Boolean(i.src)) || [];
  const copy = resolveProductCopy(product);
  const activeImage =
    images[activeImageIndex]?.src ||
    images[0]?.src ||
    'https://placehold.co/500x650/f4f0e8/5a8f44?text=KiwiGlow';

  const openLightbox = (idx: number) => { setActiveImageIndex(idx); setIsLightboxOpen(true); };
  const closeLightbox = () => setIsLightboxOpen(false);
  const moveLightbox = (d: -1 | 1) => {
    if (images.length <= 1) return;
    setActiveImageIndex((c) => (c + d + images.length) % images.length);
  };

  return (
    <>
      <article
        className="card-ivory product-card-animate relative flex h-full flex-col overflow-hidden rounded-2xl p-3"
        style={{ animationDelay: `${index * 0.06}s` }}
      >
        {/* Image */}
        <div className="product-image-bg relative overflow-hidden rounded-xl">
          <button type="button" onClick={() => openLightbox(activeImageIndex)} className="block w-full">
            <img
              src={activeImage}
              alt={copy.title}
              className="aspect-[4/5] w-full object-contain p-2"
              loading="lazy"
            />
          </button>
          <span
            className={`absolute left-2 top-2 rounded-full px-2.5 py-1 text-[9px] uppercase tracking-[0.14em] ${stockBadgeClass(product.stock_status)}`}
          >
            {stockLabel(product.stock_status)}
          </span>
        </div>

        {/* Thumbnails */}
        {images.length > 1 && (
          <div className="mt-2 flex gap-1.5">
            {images.slice(0, 4).map((img, idx) => (
              <button
                key={`${product.id}-th-${idx}`}
                type="button"
                onClick={() => openLightbox(idx)}
                className={`h-8 w-8 overflow-hidden rounded-lg border transition ${
                  activeImageIndex === idx
                    ? 'border-[var(--kiwi-sage)]'
                    : 'border-[var(--border-soft)] hover:border-[var(--border-medium)]'
                }`}
                aria-label={`Ver imagen ${idx + 1}`}
              >
                <img src={img.src} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* Copy */}
        <h2
          className="mt-3 min-h-12 font-display text-base leading-snug"
          style={{ color: 'var(--text-ink)' }}
        >
          {copy.title}
        </h2>
        {copy.description && (
          <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {copy.description}
          </p>
        )}
        <p className="mt-1 font-ui text-sm font-semibold" style={{ color: 'var(--kiwi-forest)' }}>
          {formatCrc(product.regular_price)}
        </p>

        <a
          href={buildWhatsAppLink({ ...product, name: copy.title })}
          target="_blank"
          rel="noreferrer"
          className="btn-primary mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm"
        >
          <WhatsAppIcon /> Solicitar por WhatsApp
        </a>
      </article>

      {/* Lightbox */}
      {isLightboxOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={closeLightbox}
          role="dialog"
          aria-modal="true"
          aria-label="Visor de imagen del producto"
        >
          <div
            className="relative grid max-h-[92vh] max-w-[94vw] gap-4 md:grid-cols-[minmax(0,1fr)_320px]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeLightbox}
              className="btn-ghost absolute right-2 top-2 z-10 rounded-full px-3 py-1 text-xs font-semibold"
              aria-label="Cerrar"
            >
              ✕ Cerrar
            </button>
            {images.length > 1 && (
              <>
                <button type="button" onClick={() => moveLightbox(-1)} aria-label="Imagen anterior"
                  className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-xl text-white">‹</button>
                <button type="button" onClick={() => moveLightbox(1)} aria-label="Siguiente imagen"
                  className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-xl text-white">›</button>
              </>
            )}
            <div>
              <img
                src={activeImage}
                alt={copy.title}
                className="max-h-[78vh] max-w-[92vw] rounded-2xl object-contain"
                style={{ background: '#f4f0e8' }}
              />
              {images.length > 1 && (
                <p className="mt-2 text-center text-xs text-white/70 font-ui">
                  {activeImageIndex + 1} / {images.length}
                </p>
              )}
            </div>
            <aside className="lightbox-sidebar flex max-h-[78vh] flex-col overflow-y-auto rounded-2xl p-5">
              <p className="overline">Detalles del producto</p>
              <h3 className="mt-3 font-display text-xl leading-tight" style={{ color: 'var(--text-ink)' }}>
                {copy.title}
              </h3>
              <p className="mt-2 font-ui text-sm font-semibold" style={{ color: 'var(--kiwi-forest)' }}>
                {formatCrc(product.regular_price)}
              </p>
              <p className="mt-4 whitespace-pre-line text-sm leading-relaxed" style={{ color: 'var(--text-body)' }}>
                {copy.fullDescription || 'Descripción pendiente de completar.'}
              </p>
              <a
                href={buildWhatsAppLink({ ...product, name: copy.title })}
                target="_blank"
                rel="noreferrer"
                className="btn-primary mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm"
              >
                <WhatsAppIcon /> Solicitar por WhatsApp
              </a>
            </aside>
          </div>
        </div>
      )}
    </>
  );
}

/* ─── Main Page ─────────────────────────────────────────────── */
export function StorefrontPage() {
  const [products, setProducts] = useState<WooProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isHamburgerOpen, setIsHamburgerOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [desktopProductPage, setDesktopProductPage] = useState(0);
  const [mobileProductPage, setMobileProductPage] = useState(0);
  const [ghostVisible, setGhostVisible] = useState(false);
  const [heroImageIndex, setHeroImageIndex] = useState(0);
  const [heroPrevImageIndex, setHeroPrevImageIndex] = useState<number | null>(null);
  const [isHeroTransitioning, setIsHeroTransitioning] = useState(false);
  const hamburgerRef = useRef<HTMLDivElement | null>(null);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);
  const showcaseRef = useRef<HTMLElement | null>(null);

  const categoryItems = useMemo<CategoryCarouselItem[]>(
    () => [{ slug: 'all', label: 'Todas las colecciones' }, ...CATEGORY_OPTIONS.map((o) => ({ slug: o.slug, label: o.label }))],
    [],
  );

  async function loadProducts() {
    try {
      const data = await fetchStorefrontProducts();
      setProducts(data);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void ensureOfficialCategories().catch(() => {});
    void loadProducts();
    const t = setInterval(() => void loadProducts(), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (!hamburgerRef.current?.contains(e.target as Node)) setIsHamburgerOpen(false);
      if (!categoryMenuRef.current?.contains(e.target as Node)) setIsCategoryMenuOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    const idx = categoryItems.findIndex((c) => c.slug === activeCategory);
    if (idx >= 0 && idx !== carouselIndex) setCarouselIndex(idx);
  }, [activeCategory, carouselIndex, categoryItems]);

  useEffect(() => {
    if (!showcaseRef.current) return;
    const obs = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) { setGhostVisible(true); obs.disconnect(); } },
      { threshold: 0.2 },
    );
    obs.observe(showcaseRef.current);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setHeroImageIndex((current) => {
        const next = (current + 1) % HERO_IMAGES.length;
        setHeroPrevImageIndex(current);
        setIsHeroTransitioning(true);
        return next;
      });
    }, HERO_SWITCH_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isHeroTransitioning) return;
    const timer = setTimeout(() => {
      setIsHeroTransitioning(false);
      setHeroPrevImageIndex(null);
    }, HERO_TRANSITION_MS);
    return () => clearTimeout(timer);
  }, [isHeroTransitioning]);

  const filteredProducts = useMemo(
    () => activeCategory === 'all' ? products : products.filter((p) => productHasCategory(p, activeCategory)),
    [activeCategory, products],
  );
  const desktopProductsPerPage = 4;
  const desktopTotalPages = Math.max(1, Math.ceil(filteredProducts.length / desktopProductsPerPage));
  const mobileProductsPerPage = 2;
  const mobileTotalPages = Math.max(1, Math.ceil(filteredProducts.length / mobileProductsPerPage));
  const desktopPageProducts = useMemo(() => {
    const start = desktopProductPage * desktopProductsPerPage;
    return filteredProducts.slice(start, start + desktopProductsPerPage);
  }, [desktopProductPage, filteredProducts]);
  const mobilePageProducts = useMemo(() => {
    const start = mobileProductPage * mobileProductsPerPage;
    return filteredProducts.slice(start, start + mobileProductsPerPage);
  }, [mobileProductPage, filteredProducts]);

  function selectCategory(slug: CategoryFilter) {
    setActiveCategory(slug);
    setIsCategoryMenuOpen(false);
  }

  function moveCarousel(d: -1 | 1) {
    setCarouselIndex((c) => {
      const next = (c + d + categoryItems.length) % categoryItems.length;
      setActiveCategory(categoryItems[next].slug);
      return next;
    });
  }

  function moveDesktopProducts(direction: -1 | 1) {
    setDesktopProductPage((current) => (current + direction + desktopTotalPages) % desktopTotalPages);
  }

  function moveMobileProducts(direction: -1 | 1) {
    setMobileProductPage((current) => (current + direction + mobileTotalPages) % mobileTotalPages);
  }

  useEffect(() => {
    setDesktopProductPage(0);
    setMobileProductPage(0);
  }, [activeCategory]);

  useEffect(() => {
    if (desktopProductPage > desktopTotalPages - 1) {
      setDesktopProductPage(0);
    }
  }, [desktopProductPage, desktopTotalPages]);

  useEffect(() => {
    if (mobileProductPage > mobileTotalPages - 1) {
      setMobileProductPage(0);
    }
  }, [mobileProductPage, mobileTotalPages]);

  return (
    <main
      className="kiwi-paper-bg relative min-h-screen overflow-hidden pb-24 pt-8"
    >
      <div
        className="relative z-10 mx-auto max-w-7xl"
        style={{ paddingInline: 'clamp(1rem, 5vw, 3.4rem)' }}
      >

        {/* ── NAV ── */}
        <nav className="header-band mb-8 rounded-2xl">
          <div className="hidden items-center gap-6 md:flex">
            <div className="header-logo-rail min-w-0 flex-1">
              <div className="header-logo-marquee">
                <div className="header-logo-track">
                  {BRAND_LOGOS.map((logo, index) => (
                    <div key={`head-a-${logo.alt}-${index}`} className="header-logo-item">
                      <img
                        src={logo.src}
                        alt={logo.alt}
                        className={`${logoSizeClass(logo.alt)} w-auto object-contain`}
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
                <div className="header-logo-track" aria-hidden="true">
                  {BRAND_LOGOS.map((logo, index) => (
                    <div key={`head-b-${logo.alt}-${index}`} className="header-logo-item">
                      <img
                        src={logo.src}
                        alt=""
                        className={`${logoSizeClass(logo.alt)} w-auto object-contain`}
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="mr-8 flex shrink-0 items-center gap-5">
              <a href="#colecciones" className="header-link">Colecciones</a>
              <a href="#faq" className="header-link">FAQ</a>
              <a href={buildEmailLink()} className="header-link inline-flex items-center gap-2">
                <EmailIcon /> {CONTACT_EMAIL}
              </a>
              <a href={buildFloatingWaLink()} target="_blank" rel="noreferrer" className="header-link inline-flex items-center gap-2">
                <WhatsAppIcon /> WhatsApp
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 md:hidden">
            <div className="header-logo-rail min-w-0 flex-1">
              <div className="header-logo-marquee">
                <div className="header-logo-track">
                  {BRAND_LOGOS.map((logo, index) => (
                    <div key={`head-mobile-a-${logo.alt}-${index}`} className="header-logo-item">
                      <img
                        src={logo.src}
                        alt={logo.alt}
                        className={`${logoSizeClass(logo.alt, true)} w-auto object-contain`}
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
                <div className="header-logo-track" aria-hidden="true">
                  {BRAND_LOGOS.map((logo, index) => (
                    <div key={`head-mobile-b-${logo.alt}-${index}`} className="header-logo-item">
                      <img
                        src={logo.src}
                        alt=""
                        className={`${logoSizeClass(logo.alt, true)} w-auto object-contain`}
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div ref={hamburgerRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsHamburgerOpen((o) => !o)}
                aria-label="Abrir menú"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/45 text-white"
              >
                <span className="space-y-1.5">
                  <span className="block h-0.5 w-5 rounded-full bg-current" />
                  <span className="block h-0.5 w-5 rounded-full bg-current" />
                  <span className="block h-0.5 w-5 rounded-full bg-current" />
                </span>
              </button>
              {isHamburgerOpen && (
                <nav className="glass-light absolute right-0 top-[calc(100%+0.65rem)] z-40 w-52 rounded-2xl p-2">
                  {[
                    { href: '#colecciones', label: 'Colecciones', external: false },
                    { href: '#faq', label: 'FAQ', external: false },
                    { href: buildFloatingWaLink(), label: 'WhatsApp', external: true },
                  ].map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      target={item.external ? '_blank' : undefined}
                      rel={item.external ? 'noreferrer' : undefined}
                      onClick={() => setIsHamburgerOpen(false)}
                      className="block rounded-xl px-4 py-3 font-display text-lg transition hover:bg-[var(--kiwi-pale)]"
                      style={{ color: 'var(--text-ink)' }}
                    >
                      {item.label}
                    </a>
                  ))}
                </nav>
              )}
            </div>
          </div>
        </nav>

        {/* ── HERO ── */}
        <header className="relative mb-12">
          <div className="grid gap-8 lg:grid-cols-[1fr_minmax(340px,500px)] lg:items-center">

            {/* Left: copy */}
            <div className="relative z-20 max-w-xl">
              <p className="overline mb-4 text-[1.24rem] md:text-[1.488rem]">Boutique Digital · Costa Rica</p>
              <h1 className="hero-heading text-[2.93rem] md:text-6xl lg:text-7xl">
                Estilo que<br />
                <em className="not-italic text-kiwi">ilumina</em> tu vida
              </h1>
              <p className="mt-5 max-w-md text-[1.4rem] leading-relaxed md:text-[2rem] lg:text-[2.4rem]" style={{ color: 'var(--text-muted)' }}>
                Tu selección personal de belleza y moda, solo a un mensaje de distancia.
              </p>

              {/* Category dropdown */}
              <div ref={categoryMenuRef} className="relative mt-8 inline-flex flex-col">
                <button
                  type="button"
                  onClick={() => setIsCategoryMenuOpen((o) => !o)}
                  className="btn-ghost inline-flex items-center gap-3 rounded-full px-5 py-3 font-ui text-sm font-semibold lg:px-6 lg:py-3.5 lg:text-base"
                  style={{ fontWeight: 700 }}
                >
                  Explorar colecciones
                  <span className={`text-xs transition-transform duration-200 ${isCategoryMenuOpen ? 'rotate-180' : ''}`}>▼</span>
                </button>
                {isCategoryMenuOpen && (
                  <div className="glass-light absolute top-[calc(100%+0.75rem)] z-30 w-[280px] rounded-2xl p-2.5">
                    {categoryItems.map((cat) => (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => selectCategory(cat.slug)}
                        className={`w-full rounded-xl px-3 py-2.5 text-left font-display text-base leading-relaxed transition ${
                          cat.slug === activeCategory
                            ? 'carousel-active-item'
                            : 'hover:bg-[var(--kiwi-pale)]'
                        }`}
                        style={{ color: cat.slug === activeCategory ? '#fff' : 'var(--text-ink)' }}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right: model image */}
            <div className="relative isolate h-[360px] overflow-hidden rounded-[2rem] lg:h-[580px]"
              style={{ boxShadow: 'var(--shadow-float)' }}>
              {heroPrevImageIndex !== null ? (
                <img
                  key={`hero-prev-${heroPrevImageIndex}-${heroImageIndex}`}
                  src={HERO_IMAGES[heroPrevImageIndex]}
                  alt=""
                  aria-hidden="true"
                  className={`hero-image-layer ${isHeroTransitioning ? 'hero-image-exit' : ''}`}
                  loading="eager"
                />
              ) : null}
              <img
                key={`hero-current-${heroImageIndex}`}
                src={HERO_IMAGES[heroImageIndex]}
                alt="Modelo editorial KiwiGlow"
                className={`hero-image-layer ${isHeroTransitioning ? 'hero-image-enter' : ''}`}
                loading="eager"
              />
              <div className="hero-cinematic-overlay" />
            </div>
          </div>

          {/* Logo + subtitle */}
          <div className="mx-auto mt-10 flex max-w-sm flex-col items-center text-center">
            <img
              src={withBase('/kiwi-glow-logo.png')}
              alt="Kiwi Glow"
              className="h-[15.75rem] w-[15.75rem] object-contain drop-shadow-[0_4px_16px_rgba(45,90,30,0.18)] lg:h-[23.625rem] lg:w-[23.625rem]"
              loading="eager"
            />
          </div>

          {/* Category carousel */}
          <div className="carousel-wrap mx-auto mt-6 max-w-sm rounded-2xl p-2">
            <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2">
              <button
                type="button"
                onClick={() => moveCarousel(-1)}
                className="btn-ghost h-12 w-12 rounded-xl text-center font-ui text-xl font-bold"
                aria-label="Categoría anterior"
              >‹</button>
              <button
                type="button"
                onClick={() => selectCategory(categoryItems[carouselIndex].slug)}
                className="rounded-xl px-3 py-2 text-center transition hover:bg-[var(--kiwi-pale)]"
              >
                <p className="overline text-[11px]">Categoría activa</p>
                <p className="mt-1 font-display text-xl leading-tight" style={{ color: 'var(--text-ink)' }}>
                  {categoryItems[carouselIndex].label}
                </p>
              </button>
              <button
                type="button"
                onClick={() => moveCarousel(1)}
                className="btn-ghost h-12 w-12 rounded-xl text-center font-ui text-xl font-bold"
                aria-label="Siguiente categoría"
              >›</button>
            </div>
          </div>
        </header>

        {/* ── ERROR ── */}
        {error && (
          <div className="mb-6 rounded-xl border border-rose-300/60 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            Error cargando productos: {error}
          </div>
        )}

        {/* ── PRODUCT GRID ── */}
        <section id="colecciones" ref={showcaseRef} className="space-y-4">
          {loading ? (
            <SkeletonGrid visible={ghostVisible} />
          ) : filteredProducts.length === 0 ? (
            <EmptyShelf />
          ) : (
            <>
              <div className="carousel-wrap mx-auto hidden max-w-sm rounded-2xl p-2 md:block">
                <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2">
                  <button
                    type="button"
                    onClick={() => moveDesktopProducts(-1)}
                    className="btn-ghost h-12 w-12 rounded-xl text-center font-ui text-xl font-bold"
                    aria-label="Página anterior de productos"
                  >
                    ‹
                  </button>
                  <div className="rounded-xl px-3 py-2 text-center">
                    <p className="overline text-[11px]">Productos</p>
                    <p className="mt-1 font-display text-xl leading-tight" style={{ color: 'var(--text-ink)' }}>
                      {desktopProductPage + 1} / {desktopTotalPages}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => moveDesktopProducts(1)}
                    className="btn-ghost h-12 w-12 rounded-xl text-center font-ui text-xl font-bold"
                    aria-label="Siguiente página de productos"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="carousel-wrap mx-auto max-w-sm rounded-2xl p-2 md:hidden">
                <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2">
                  <button
                    type="button"
                    onClick={() => moveMobileProducts(-1)}
                    className="btn-ghost h-12 w-12 rounded-xl text-center font-ui text-xl font-bold"
                    aria-label="Página anterior de productos"
                  >
                    ‹
                  </button>
                  <div className="rounded-xl px-3 py-2 text-center">
                    <p className="overline text-[11px]">Productos</p>
                    <p className="mt-1 font-display text-xl leading-tight" style={{ color: 'var(--text-ink)' }}>
                      {mobileProductPage + 1} / {mobileTotalPages}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => moveMobileProducts(1)}
                    className="btn-ghost h-12 w-12 rounded-xl text-center font-ui text-xl font-bold"
                    aria-label="Siguiente página de productos"
                  >
                    ›
                  </button>
                </div>
              </div>

              <section className="grid grid-cols-2 gap-4 md:hidden">
                {mobilePageProducts.map((p, i) => (
                  <ProductCard key={p.id} product={p} index={i} />
                ))}
              </section>

              <section className="hidden grid-cols-4 gap-4 md:grid">
                {desktopPageProducts.map((p, i) => (
                  <ProductCard key={p.id} product={p} index={i} />
                ))}
              </section>
            </>
          )}
        </section>

        {/* ── FAQ ── */}
        <section
          id="faq"
          className="glass-light mt-16 rounded-2xl p-5 md:p-8"
        >
          <p className="overline">FAQ</p>
          <h2 className="mt-2 font-display text-4xl md:text-[2.65rem]" style={{ color: 'var(--text-ink)' }}>
            Preguntas Frecuentes
          </h2>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {[
              { q: '¿Cómo compro?', a: 'Elige tu producto y pulsa "Pedir por WhatsApp" para confirmar disponibilidad y pago.' },
              { q: '¿Hacen envíos?', a: 'Sí. Trabajamos con entrega local y opciones bajo pedido según el producto.' },
              { q: '¿Los precios incluyen impuestos?', a: 'Todos los precios mostrados son el precio final en colones costarricenses.' },
              { q: '¿Cómo sé si el producto está disponible?', a: 'El badge "Stock en CR" indica disponibilidad inmediata. "Bajo Pedido" tiene tiempo de entrega estimado.' },
            ].map((faq) => (
              <article key={faq.q} className="faq-card rounded-xl p-4 md:p-5">
                <h3 className="font-display text-2xl leading-tight" style={{ color: 'var(--text-ink)' }}>
                  {faq.q}
                </h3>
                <p className="mt-2 text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {faq.a}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* ── FOOTER ── */}
        <footer className="mt-10 pb-4 text-center">
          <p className="font-ui text-xs" style={{ color: 'var(--text-faint)' }}>
            © {new Date().getFullYear()} KiwiGlow CR · Boutique Digital
          </p>
          <a
            href={buildEmailLink()}
            className="mt-2 inline-flex items-center gap-2 font-ui text-xs text-[var(--kiwi-forest)] hover:underline"
          >
            <EmailIcon /> {CONTACT_EMAIL}
          </a>
        </footer>
      </div>

      {/* ── FLOATING WA ── */}
      <a
        id="whatsapp"
        href={buildFloatingWaLink()}
        target="_blank"
        rel="noreferrer"
        className="wa-float fixed bottom-6 right-6 z-50 inline-flex items-center gap-2 rounded-full px-5 py-3 font-ui text-sm font-semibold"
      >
        <WhatsAppIcon /> WhatsApp
      </a>
    </main>
  );
}
