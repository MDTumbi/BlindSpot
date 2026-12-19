"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, Loader2, UserPlus } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Sign up failed.");
      }
      localStorage.setItem("blindspot_token", data.token);
      localStorage.setItem("blindspot_user", JSON.stringify(data.user));
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign up failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mesh-bg flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link href="/" className="mb-4 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#54e78b]/35 bg-[#54e78b]/10 text-[#54e78b]">
              <Eye className="h-5 w-5" />
            </div>
            <span className="font-display text-2xl font-bold tracking-tight text-white">
              BlindSpot
            </span>
          </Link>
          <div className="font-mono text-xs uppercase tracking-widest text-emerald-400/80">
            AUTH // CREATE ACCOUNT
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-white">
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Keep your website audits and PDF reports strictly private to you.
          </p>
        </div>

        <div className="glass-card rounded-lg p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="name"
                className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-400"
              >
                Full Name
              </label>
              <input
                id="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mohammed"
                className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] px-3.5 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
              />
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-400"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] px-3.5 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-400"
              >
                Password (min 6 chars)
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] px-3.5 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#54e78b] px-6 font-display text-sm font-bold text-[#05120a] transition hover:bg-[#6ef09f] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-zinc-400">
            Already have an account?{" "}
            <Link
              href="/signin"
              className="font-medium text-[#54e78b] hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
