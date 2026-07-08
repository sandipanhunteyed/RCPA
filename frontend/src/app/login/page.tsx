import { LoginForm } from "@/components/auth/LoginForm";
import { Card } from "@/components/ui/card";

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,#d5f2eb,transparent_45%),#f7fbfa] px-4">
      <Card className="w-full max-w-md p-6">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid size-14 place-items-center rounded-lg bg-brand-600 text-2xl font-bold text-white">R</div>
          <h1 className="text-2xl font-bold text-brand-900">Medical RCPA Login</h1>
          <p className="text-sm text-slate-500">Secure field survey workspace</p>
        </div>
        <LoginForm />
      </Card>
    </main>
  );
}
