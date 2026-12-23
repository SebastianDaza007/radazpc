import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import IndicatorsView from "@/components/IndicatorsView";
import { getIndicators } from "@/lib/indicators";
import { AUTH_COOKIE, authConfigured, tokenMatches } from "@/lib/indicators.auth";
import { site } from "@/lib/site";
import { logout } from "./actions";

export const prefetch = "force-disabled";

// Internal page: neutral title and noindex; unauthenticated requests get a 404 without revealing the login path.
export const metadata: Metadata = {
  title: site.name,
  robots: { index: false, follow: false },
};

async function Gate() {
  // Read cookies() first so Next.js 16 (cacheComponents) always marks this route dynamic,
  // even during CI builds where ADMIN_* runtime secrets are absent.
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  // Fail closed: without valid credentials return 404 and render no internal shell or data.
  if (!authConfigured() || !tokenMatches(token)) notFound();

  const data = await getIndicators();
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-16">
      <p className="eyebrow">Uso interno</p>
      <h1 className="display mt-4 text-3xl sm:text-5xl">Indicadores por sucursal</h1>
      <form action={logout} className="mt-4">
        <button type="submit" className="text-sm text-mist/60 underline underline-offset-4 hover:text-lime">
          Cerrar sesión
        </button>
      </form>
      <IndicatorsView data={data} />
    </main>
  );
}

export default function IndicatorsPage() {
  return (
    <Suspense fallback={null}>
      <Gate />
    </Suspense>
  );
}
