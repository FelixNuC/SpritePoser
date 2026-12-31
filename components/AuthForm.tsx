"use client";

import Link from "next/link";
import { useState } from "react";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isLogin = mode === "login";

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const form = Object.fromEntries(new FormData(e.currentTarget));
    if (!isLogin && form.password !== form.confirm) {
      setError("Las contraseñas no coinciden");
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error del servidor");
      window.location.href = "/editor";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado");
      setLoading(false);
    }
  };

  return (
    <main className="auth">
      <form className="auth-card" onSubmit={onSubmit}>
        <h1 className="brand big">SpritePoser</h1>
        <p className="muted">{isLogin ? "Inicia sesión para posar tus maniquíes." : "Crea tu cuenta."}</p>

        {isLogin ? (
          <label className="field col">
            <span>Email o usuario</span>
            <input name="login" autoComplete="username" required />
          </label>
        ) : (
          <>
            <label className="field col">
              <span>Email</span>
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label className="field col">
              <span>Usuario</span>
              <input name="username" autoComplete="username" required minLength={3} maxLength={24} />
            </label>
          </>
        )}
        <label className="field col">
          <span>Contraseña</span>
          <input name="password" type="password" autoComplete={isLogin ? "current-password" : "new-password"} required minLength={isLogin ? 1 : 8} />
        </label>
        {!isLogin && (
          <label className="field col">
            <span>Repite la contraseña</span>
            <input name="confirm" type="password" autoComplete="new-password" required />
          </label>
        )}

        {error && <p className="error">{error}</p>}
        <button className="btn primary wide" disabled={loading}>
          {loading ? "..." : isLogin ? "Entrar" : "Crear cuenta"}
        </button>
        <p className="muted small">
          {isLogin ? <>¿No tienes cuenta? <Link href="/register">Regístrate</Link></> : <>¿Ya tienes cuenta? <Link href="/login">Inicia sesión</Link></>}
        </p>
      </form>
    </main>
  );
}
