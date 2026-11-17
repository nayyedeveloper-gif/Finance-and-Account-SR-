"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Lock, User, Languages, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";
import { ThemeToggle } from "@/components/theme-toggle";

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const { t, locale, toggle } = useI18n();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(loginId, password, remember);
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || t("login.loginFailed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-primary" />
      <div className="pointer-events-none absolute -top-24 right-[12%] size-72 rounded-full bg-white/10" />

      <div className="absolute top-5 right-5 flex items-center gap-2">
        <ThemeToggle />
        <Button variant="outline" size="sm" onClick={toggle} className="gap-1.5">
          <Languages className="h-4 w-4" />
          {locale === "en" ? "EN" : "MM"}
        </Button>
      </div>

      <Card className="relative z-10 w-full max-w-sm gap-0 py-0 shadow-lg">
        <CardHeader className="px-6 pt-8 pb-5 text-center">
          <Image
            src="/logo.png"
            alt="29 Jewellery"
            width={292}
            height={387}
            priority
            className="mx-auto mb-4 h-20 w-auto object-contain"
          />
          <CardTitle className="text-xl font-semibold tracking-tight">
            {t("login.title")}
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t("login.subtitle")}</p>
        </CardHeader>
        <CardContent className="px-6 pb-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login" className="text-xs font-semibold text-foreground">
                {t("login.emailLabel")}
              </Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="login"
                  type="text"
                  placeholder="admin@29jewellery.com"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  className="h-10 pl-10"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-semibold text-foreground">
                {t("login.passwordLabel")}
              </Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <PasswordInput
                  id="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 pl-10"
                  required
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="remember"
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <Label htmlFor="remember" className="cursor-pointer text-xs font-normal text-muted-foreground">
                {t("login.rememberMe")}
              </Label>
            </div>
            {error && (
              <p className="rounded-md border border-destructive/20 bg-destructive/10 p-2.5 text-xs font-medium text-destructive">{error}</p>
            )}
            <Button
              type="submit"
              className="h-10 w-full font-semibold"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("login.signingIn")}
                </>
              ) : (
                t("login.signIn")
              )}
            </Button>
          </form>
        </CardContent>
        <div className="flex items-center justify-center gap-1.5 border-t bg-muted/50 px-6 py-3 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
          <span>{t("login.secure")}</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-foreground">29 ERP</span>
        </div>
      </Card>
    </div>
  );
}
