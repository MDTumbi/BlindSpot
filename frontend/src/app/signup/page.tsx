"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, EyeOff, Loader2, UserPlus } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.1 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [step, setStep] = useState<"details" | "otp">("details");
  const [otp, setOtp] = useState("");
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setOauthNotice(null);

    if (step === "details") {
      if (password.length < 6) {
        setError("Password must be at least 6 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/api/auth/signup/request-otp`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || "Could not send verification code.");
        }
        setStep("otp");
        setInfo(`We sent a 6-digit verification code to ${email.trim()}.`);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not send verification code."
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    // Step 2: Verify 6-digit OTP
    if (otp.trim().length !== 6) {
      setError("Please enter the 6-digit verification code.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/signup/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: otp.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Invalid verification code.");
      }
      localStorage.setItem("blindspot_token", data.token);
      localStorage.setItem("blindspot_user", JSON.stringify(data.user));
      router.push("/");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid verification code."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mesh-bg flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-7 flex flex-col items-center text-center">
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
            Your website audits and PDF reports stay private to your account.
          </p>
        </div>

        <div className="glass-card rounded-lg p-6">
          {/* OAuth Providers */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                window.location.href = `${API_BASE}/api/auth/google/login`;
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#08090d] px-3 text-xs font-medium text-zinc-100 transition hover:border-white/30 hover:bg-white/[0.04]"
            >
              <GoogleIcon />
              Google
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = `${API_BASE}/api/auth/github/login`;
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#08090d] px-3 text-xs font-medium text-zinc-100 transition hover:border-white/30 hover:bg-white/[0.04]"
            >
              <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.11.79-.25.79-.55v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
              </svg>
              GitHub
            </button>
          </div>

          {oauthNotice && (
            <div className="mt-3 rounded-lg border border-cyan-500/25 bg-cyan-500/[0.07] px-3 py-2 text-xs text-cyan-200">
              {oauthNotice}
            </div>
          )}

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              or continue with email
            </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {step === "otp" ? (
              <>
                {info && (
                  <div className="rounded-lg border border-[#54e78b]/30 bg-[#54e78b]/10 p-3 text-xs text-[#54e78b]">
                    {info}
                  </div>
                )}
                <div>
                  <label
                    htmlFor="otp"
                    className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-400"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] px-3.5 text-center font-mono text-lg tracking-[0.4em] text-white placeholder-zinc-600 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep("details");
                    setOtp("");
                    setError(null);
                    setInfo(null);
                  }}
                  className="w-full text-center text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Change email or resend code
                </button>
              </>
            ) : (
              <>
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
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] px-3.5 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
                  />
                </div>

                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-400"
                  >
                    Email Address
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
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
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] pl-3.5 pr-11 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirm-password"
                    className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-400"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] px-3.5 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
                  />
                </div>
              </>
            )}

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
              {loading
                ? step === "details"
                  ? "Sending code..."
                  : "Verifying..."
                : step === "details"
                ? "Send Verification Code"
                : "Verify & Create Account"}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-zinc-500">
            By creating an account, you agree to keep your credentials secure.
          </p>

          <p className="mt-4 text-center text-xs text-zinc-400">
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
