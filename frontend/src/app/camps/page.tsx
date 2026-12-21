"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, pageUrl } from "@/lib/api";
import type { Page } from "@/types/master";

type CampRow = {
  id: string;
  camp_date: string;
  doctor_id?: string | null;
  doctor_name: string;
  venue: string;
  start_time: string;
  end_time: string;
  patients_attended: number;
  prescriptions_generated: number;
  business_generated_pts: string | number;
  pob_amount: string | number;
  prescription_items?: { product_name?: string }[];
  created_by_name: string | null;
};

type DoctorOption = { id: string; name: string };

export default function CampsPage() {
  const qc = useQueryClient();
  const [campDate, setCampDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [doctorId, setDoctorId] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [venue, setVenue] = useState("");
  const [startTime, setStartTime] = useState("09:30");
  const [endTime, setEndTime] = useState("13:30");
  const [patients, setPatients] = useState("0");
  const [prescriptions, setPrescriptions] = useState("0");
  const [pts, setPts] = useState("0");
  const [pob, setPob] = useState("0");
  const [rxTrackedProducts, setRxTrackedProducts] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  function startEdit(c: CampRow) {
    setEditingId(c.id);
    setCampDate(c.camp_date);
    setDoctorId(c.doctor_id ?? "");
    setDoctorName(c.doctor_name);
    setVenue(c.venue);
    setStartTime(c.start_time);
    setEndTime(c.end_time);
    setPatients(String(c.patients_attended ?? 0));
    setPrescriptions(String(c.prescriptions_generated ?? 0));
    setPts(String(c.business_generated_pts ?? 0));
    setPob(String(c.pob_amount ?? 0));
    setRxTrackedProducts((c.prescription_items ?? []).map((x) => x.product_name ?? "").filter(Boolean).join(", "));
  }

  function resetForm() {
    setEditingId(null);
    setVenue("");
    setPatients("0");
    setPrescriptions("0");
    setPts("0");
    setPob("0");
    setRxTrackedProducts("");
  }

  const doctors = useQuery({
    queryKey: ["doctors-camp-select"],
    queryFn: () => api<Page<DoctorOption>>(pageUrl("/doctors", { size: 200 })),
  });
  const camps = useQuery({
    queryKey: ["doctor-camps"],
    queryFn: () => api<CampRow[]>("/doctor-camps"),
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const dId = sp.get("doctor_id");
    const dName = sp.get("doctor_name");
    if (dId) setDoctorId(dId);
    if (dName) setDoctorName(dName);
  }, []);

  const createCamp = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({
        camp_date: campDate,
        doctor_id: doctorId || null,
        doctor_name: doctorName,
        venue,
        start_time: startTime,
        end_time: endTime,
        patients_attended: Number(patients || 0),
        prescriptions_generated: Number(prescriptions || 0),
        business_generated_pts: Number(pts || 0),
        pob_amount: Number(pob || 0),
        prescription_items: rxTrackedProducts
          ? rxTrackedProducts.split(",").map((s) => ({ product_name: s.trim() })).filter((x) => x.product_name)
          : [],
      });
      return editingId
        ? api(`/doctor-camps/${editingId}`, { method: "PATCH", body })
        : api("/doctor-camps", { method: "POST", body });
    },
    onSuccess: () => {
      const wasEditing = Boolean(editingId);
      qc.invalidateQueries({ queryKey: ["doctor-camps"] });
      resetForm();
      toast({ title: wasEditing ? "Camp details updated" : "Camp details saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const deleteCamp = useMutation({
    mutationFn: (id: string) => api(`/doctor-camps/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-camps"] });
      toast({ title: "Camp deleted", tone: "success" });
    },
    onError: (e) => toast({ title: "Delete failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">OPD Camp (Prescription Tracking)</h1>
          <p className="text-sm text-muted-foreground">MR stays with the doctor during OPD to track live prescriptions, patients attended, and POB (separate from Campaigns).</p>
        </div>

        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">1. Camp Date<input type="date" value={campDate} onChange={(e) => setCampDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">Select Doctor (Optional)
              <select
                value={doctorId}
                onChange={(e) => {
                  const id = e.target.value;
                  setDoctorId(id);
                  const found = (doctors.data?.items ?? []).find((d) => d.id === id);
                  if (found) setDoctorName(found.name);
                }}
                className="mt-1 w-full rounded border px-2 py-1"
              >
                <option value="">-- Custom / Select --</option>
                {(doctors.data?.items ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">2. Camp Doctor&apos;s Name<input value={doctorName} onChange={(e) => setDoctorName(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">3. Place / Venue of Camp<input value={venue} onChange={(e) => setVenue(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">4. Camp Start Time<input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">5. Camp End Time<input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">6. Total No. of Patients Attended<input type="number" value={patients} onChange={(e) => setPatients(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">7. Total No. of Prescriptions Generated<input type="number" value={prescriptions} onChange={(e) => setPrescriptions(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">8. Business Generated (PTS) Rs.<input type="number" value={pts} onChange={(e) => setPts(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm">9. POB Amount from Chemist Rs.<input type="number" value={pob} onChange={(e) => setPob(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
            <label className="text-sm sm:col-span-2">10. Prescriptions Tracked (Products, comma-separated)<input value={rxTrackedProducts} onChange={(e) => setRxTrackedProducts(e.target.value)} placeholder="e.g. Absoliv, Doremax, Xendef 12" className="mt-1 w-full rounded border px-2 py-1" /></label>
            <div className="flex items-end gap-2">
              <Button onClick={() => createCamp.mutate()} disabled={!doctorName || !venue || createCamp.isPending}>
                {createCamp.isPending ? "Saving..." : editingId ? "Update Camp" : "Save Camp"}
              </Button>
              {editingId && (
                <Button type="button" variant="secondary" onClick={resetForm}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search camps by Doctor, Venue, or Date..."
              className="w-full max-w-sm rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Doctor</th>
                  <th className="py-2 pr-3">Venue</th>
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Patients</th>
                  <th className="py-2 pr-3">Rx</th>
                  <th className="py-2 pr-3">Business (PTS)</th>
                  <th className="py-2 pr-3">POB (Rs.)</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {(camps.data ?? [])
                  .filter((c) => {
                    const q = searchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (c.doctor_name ?? "").toLowerCase().includes(q) ||
                      (c.venue ?? "").toLowerCase().includes(q) ||
                      (c.camp_date ?? "").toLowerCase().includes(q)
                    );
                  })
                  .map((c) => (
                  <tr key={c.id} className="border-b">
                    <td className="py-2 pr-3">{c.camp_date}</td>
                    <td className="py-2 pr-3 font-medium">{c.doctor_name}</td>
                    <td className="py-2 pr-3">{c.venue}</td>
                    <td className="py-2 pr-3">{c.start_time} - {c.end_time}</td>
                    <td className="py-2 pr-3">{c.patients_attended}</td>
                    <td className="py-2 pr-3">{c.prescriptions_generated}</td>
                    <td className="py-2 pr-3">Rs. {c.business_generated_pts}</td>
                    <td className="py-2 pr-3">Rs. {c.pob_amount}</td>
                    <td className="py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => startEdit(c)} title="Edit" className="rounded p-1 text-blue-600 hover:bg-blue-50">
                          <Pencil size={15} />
                        </button>
                        <button type="button" onClick={() => deleteCamp.mutate(c.id)} title="Delete" className="rounded p-1 text-rose-600 hover:bg-rose-50">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(camps.data ?? []).length === 0 && (
                  <tr><td colSpan={9} className="py-6 text-center text-muted-foreground">No camps recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
