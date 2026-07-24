import { AppShell } from "@/components/layout/AppShell";
import { ReminderDetailContent } from "@/components/reminders/ReminderDetailDrawer";

export default async function ReminderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <AppShell>
      <div className="mb-5">
        <p className="text-xs font-black uppercase tracking-wide text-slate-400">Reminders</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-brand-900">Reminder Detail</h1>
        <p className="muted-copy">Review the full reminder history, recipients, delivery progress, and follow-up actions.</p>
      </div>
      <ReminderDetailContent reminderId={id} embedded />
    </AppShell>
  );
}
