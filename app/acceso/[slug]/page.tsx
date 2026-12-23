import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import IndicatorsLogin from "@/components/IndicatorsLogin";
import { AUTH_COOKIE, adminPathMatches, authConfigured, tokenMatches } from "@/lib/indicators.auth";
import { site } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export const prefetch = "force-disabled";

export const metadata: Metadata = {
  title: site.name,
  robots: { index: false, follow: false },
};

export function generateStaticParams() {
  // Con Cache Components no se permite un array vacío; el placeholder siempre termina en notFound().
  return [{ slug: "__placeholder__" }];
}

async function AccessGate({ params }: Props) {
  // Read cookies() first so builds and background prerenders never bake static 404s or
  // unconfigured-auth pages into R2 before checking params/process.env.
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  const { slug } = await params;
  if (!adminPathMatches(slug)) notFound();
  if (!authConfigured()) {
    return (
      <main className="mx-auto w-full max-w-lg px-6 py-16 sm:py-24">
        <Link href="/" className="text-sm text-mist/70 underline underline-offset-4">
          Volver a {site.name}
        </Link>
        <p className="mt-8 text-mist/70">El acceso de administradores todavía no está configurado.</p>
      </main>
    );
  }
  if (tokenMatches(token)) redirect("/indicadores");
  return (
    <main className="mx-auto w-full max-w-lg px-6 py-16 sm:py-24">
      <Link href="/" className="text-sm text-mist/70 underline underline-offset-4">
        Volver a {site.name}
      </Link>
      <p className="eyebrow mt-12">Administración</p>
      <h1 className="display mt-4 text-3xl sm:text-4xl">Acceso de administradores</h1>
      <p className="mt-4 text-mist/70">Ingresá para consultar los indicadores mensuales del taller.</p>
      <IndicatorsLogin slug={slug} />
    </main>
  );
}

export default function AdminAccessPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <AccessGate params={params} />
    </Suspense>
  );
}
