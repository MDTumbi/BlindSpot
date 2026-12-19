"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) {
      router.replace("/signin?error=missing_token");
      return;
    }

    fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          localStorage.setItem("blindspot_token", token);
          localStorage.setItem("blindspot_user", JSON.stringify(data.user));
          router.replace("/");
        } else {
          router.replace("/signin?error=invalid_token");
        }
      })
      .catch(() => {
        router.replace("/signin?error=network");
      });
  }, [router]);

  return (
    <div className="mesh-bg flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-zinc-300">
      <Loader2 className="h-6 w-6 animate-spin text-[#54e78b]" />
      <span className="font-mono text-xs">Completing Google sign-in...</span>
    </div>
  );
}
