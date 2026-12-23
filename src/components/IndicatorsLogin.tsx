"use client";

import { useActionState, useState } from "react";
import { login, type LoginState } from "../../app/indicadores/actions";

export default function IndicatorsLogin({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null });
  const [username, setUsername] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const errorId = state.error ? "login-error" : undefined;
  return (
    <form action={action} className="mt-10 grid max-w-sm gap-4">
      <input type="hidden" name="slug" value={slug} />
      <div className="field-row">
        <label htmlFor="admin-username" className="text-sm font-bold">
          Usuario
        </label>
        <input
          id="admin-username"
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoComplete="username"
          maxLength={100}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={Boolean(state.error)}
          aria-describedby={errorId}
          className="w-full min-h-[46px] rounded bg-ink px-3 text-mist"
        />
      </div>
      <div className="field-row">
        <label htmlFor="ind-password" className="text-sm font-bold">
          Contraseña
        </label>
        <div className="relative">
          <input
            id="ind-password"
            name="password"
            type={showPassword ? "text" : "password"}
            maxLength={256}
            required
            autoComplete="current-password"
            aria-invalid={Boolean(state.error)}
            aria-describedby={errorId}
            className="w-full min-h-[46px] rounded bg-ink pl-3 pr-12 text-mist"
          />
          <button
            type="button"
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            aria-controls="ind-password"
            aria-pressed={showPassword}
            onClick={() => setShowPassword((show) => !show)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-mist/60 transition-colors hover:text-lime focus-visible:text-lime"
          >
            {showPassword ? (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-10-8-10-8a18.5 18.5 0 0 1 5.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
                <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                <line x1="2" y1="2" x2="22" y2="22" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        </div>
      </div>
      {state.error && (
        <p id="login-error" role="alert" className="text-sm text-lime">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-lime disabled:cursor-not-allowed disabled:opacity-60">
        {pending ? "Ingresando…" : "Ingresar"}
      </button>
    </form>
  );
}
