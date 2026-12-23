"use server";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  AUTH_COOKIE,
  adminPathMatches,
  authConfigured,
  passwordMatches,
  sessionToken,
  SESSION_SECONDS,
  usernameMatches,
} from "@/lib/indicators.auth";
import {
  clientKey,
  decodeCookie,
  encodeCookie,
  getAttempts,
  nextAttempts,
  recordFailure,
  recordSuccess,
  secondsLeft,
  strictest,
} from "@/lib/indicators.ratelimit";

export type LoginState = { error: string | null };

const FAILS_COOKIE = "indicators_fails";

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  // Gate direct Server Action invocations behind ADMIN_PATH before revealing config state or running auth.
  if (!adminPathMatches(String(formData.get("slug") ?? ""))) notFound();
  if (!authConfigured()) return { error: "El acceso de administradores todavía no está configurado." };
  const secret = process.env.ADMIN_SESSION_SECRET!;
  const jar = await cookies();
  const key = clientKey(await headers());
  const now = Date.now();
  const ipAttempts = getAttempts(key, now);
  const cookieAttempts = decodeCookie(jar.get(FAILS_COOKIE)?.value, secret, now);
  const known = strictest(ipAttempts, cookieAttempts);

  const wait = secondsLeft(known, now);
  if (wait > 0) return { error: `Demasiados intentos. Esperá ${wait} s antes de volver a probar.` };

  const validPassword = await passwordMatches(String(formData.get("password") ?? ""));
  if (!usernameMatches(String(formData.get("username") ?? "")) || !validPassword) {
    // Update the IP store strictly from IP attempts so a browser cookie cannot poison a shared NAT IP.
    const nextIp = recordFailure(key, ipAttempts, now);
    const nextCookie = nextAttempts(known, now);
    jar.set(FAILS_COOKIE, encodeCookie(nextCookie, secret), cookieOptions(60 * 60));
    const left = secondsLeft(strictest(nextIp, nextCookie), now);
    return { error: left > 0 ? `Datos incorrectos. Esperá ${left} s para el próximo intento.` : "Usuario o contraseña incorrectos." };
  }

  recordSuccess(key);
  jar.delete({ name: FAILS_COOKIE, path: "/" });
  jar.set(AUTH_COOKIE, sessionToken(), cookieOptions(SESSION_SECONDS));
  redirect("/indicadores");
}

export async function logout(): Promise<void> {
  (await cookies()).set(AUTH_COOKIE, "", cookieOptions(0));
  redirect("/");
}
