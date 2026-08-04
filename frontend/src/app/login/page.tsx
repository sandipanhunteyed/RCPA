"use client";

import { motion } from "framer-motion";
import { Activity, BarChart3, ClipboardCheck, ShieldCheck } from "lucide-react";
import { AnimatedAuthBackground } from "@/components/auth/AnimatedAuthBackground";
import { LoginForm } from "@/components/auth/LoginForm";
import { Card } from "@/components/ui/card";

export default function LoginPage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <AnimatedAuthBackground />
      <div className="relative grid min-h-screen px-4 py-8 lg:grid-cols-[1.1fr_0.9fr] lg:px-12">
        <section className="hidden flex-col justify-between py-6 text-white lg:flex">
          <div>
            <div className="flex items-center gap-3"><div className="grid size-12 place-items-center rounded-2xl bg-white/15 text-xl font-black backdrop-blur-sm">R</div><div><p className="font-black">RCPA CRM</p><p className="text-sm text-brand-100">Medical field force management</p></div></div>
            <h1 className="mt-16 max-w-2xl text-5xl font-black leading-tight tracking-tight">Premium RCPA intelligence for pharmaceutical field teams.</h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-brand-100">Capture retailer, competitor, doctor and hospital data with dynamic templates, approval workflows and Excel-ready exports.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-3"><div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm"><Activity className="mb-4" /><p className="font-black">Live surveys</p><p className="text-sm text-brand-100">Product-wise RCPA capture</p></div><div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm"><ClipboardCheck className="mb-4" /><p className="font-black">Submissions</p><p className="text-sm text-brand-100">Final survey workflow</p></div><div className="rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm"><BarChart3 className="mb-4" /><p className="font-black">Insights</p><p className="text-sm text-brand-100">Coverage and pricing</p></div></div>
        </section>
        <section className="grid place-items-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="w-full max-w-md"
          >
            <Card className="p-7">
              <div className="mb-7 text-center">
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-brand-600 text-2xl font-black text-white shadow-soft">R</div>
                <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-black text-brand-700"><ShieldCheck size={14} /> Secure workspace</div>
                <h1 className="text-2xl font-black tracking-tight text-brand-900">Sign in to RCPA CRM</h1>
                <p className="muted-copy">Use your field force credentials to continue.</p>
              </div>
              <LoginForm />
            </Card>
          </motion.div>
        </section>
      </div>
    </main>
  );
}
