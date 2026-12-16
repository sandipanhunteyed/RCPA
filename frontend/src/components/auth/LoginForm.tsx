"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { loginSchema } from "@/lib/validators";
import { login } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function LoginForm() {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: "admin@rcpa.local", password: "admin123" } });

  async function onSubmit(values: z.infer<typeof loginSchema>) {
    setErrorMsg(null);
    try {
      await login(values.email.trim(), values.password);
      window.location.assign("/admin/dashboard");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Login failed. Please check your credentials and internet connection.");
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}
      <div className="space-y-1.5">
        <label>Email</label>
        <input {...form.register("email")} autoComplete="email" />
        {form.formState.errors.email?.message && <p className="text-xs font-semibold text-rose-600">{form.formState.errors.email.message}</p>}
      </div>
      <div className="space-y-1.5">
        <label>Password</label>
        <input type="password" {...form.register("password")} autoComplete="current-password" />
        {form.formState.errors.password?.message && <p className="text-xs font-semibold text-rose-600">{form.formState.errors.password.message}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Signing in..." : "Login"}</Button>
    </form>
  );
}
