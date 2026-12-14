"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { loginSchema } from "@/lib/validators";
import { login } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function LoginForm() {
  const router = useRouter();
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: "admin@rcpa.local", password: "admin123" } });

  async function onSubmit(values: z.infer<typeof loginSchema>) {
    await login(values.email, values.password);
    router.push("/admin/dashboard");
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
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
      <Button className="w-full" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Signing in..." : "Login"}</Button>
    </form>
  );
}
