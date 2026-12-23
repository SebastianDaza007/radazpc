export type Branch = {
  id: string;
  name: string;
  /** Short street label used in selectors. */
  street: string;
  address: string;
  phone: string;
  /** International format without "+", as wa.me expects. */
  whatsapp: string;
  rating: number;
  reviewCount: number;
  closes: string;
  maps: string;
  mapSeed: number;
  reviews: string[];
};

/** Google ratings and review counts are a snapshot taken on this date. */
export const RATINGS_DATE = "14/10/2026";

export const branches: Branch[] = [
  {
    id: "zs",
    name: "Sucursal Zona Sur",
    street: "Barrio Pablo Saravia",
    address: "Aguaray 26, entre Mar Rojo y Mar Arábigo Salta",
    phone: "0387 565-9971",
    whatsapp: "5493875659971",
    rating: 5,
    reviewCount: 100,
    closes: "Cierra a las 23:00",
    maps: "https://maps.app.goo.gl/KpkHbgqHUiJkvsgG8",
    mapSeed: 3,
    reviews: [
      "Excelente servicio, rápido y efectivo.",
      "Muy buena atención, me solucionaron el problema en muy poco tiempo.",
      "Muy buena atención, rápidos y confiables en la entrega.",
    ],
  },
  {
    id: "zn",
    name: "Sucursal Zona Norte",
    street: "Barrio Universidad Católica",
    address:
      "Barrio Universidad Católica, Mz. 507 Casa 18, San Mateo Apóstol esquina San Pedro Apóstol, Salta",
    phone: "0387 527-8489",
    whatsapp: "5493875278489",
    rating: 5,
    reviewCount: 58,
    closes: "Cierra a las 23:00",
    maps: "https://maps.app.goo.gl/ABKnF51QQJ6NS5zS8",
    mapSeed: 7,
    reviews: [
      "Excelente atención, me hicieron cambio de pasta en CPU y GPU.",
      "Buena atención, precios accesibles y trabajo de muy buena calidad.",
      "Excelente servicio, información clara, recomendable 100%.",
    ],
  },
];

export const totalReviews = branches.reduce((sum, b) => sum + b.reviewCount, 0);

/** Review-weighted average rating across branches. */
export const averageRating = branches.reduce((sum, b) => sum + b.rating * b.reviewCount, 0) / totalReviews;

/** es-AR rating with one decimal ("5,0"). */
export function formatRating(rating: number): string {
  return rating.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function whatsappUrl(branch: Branch, text?: string): string {
  const base = `https://wa.me/${branch.whatsapp}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
