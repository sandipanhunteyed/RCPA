"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { MasterImportDialog } from "@/components/masters/MasterImportDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, downloadMasterFile, pageUrl } from "@/lib/api";
import { captureLocation } from "@/lib/geo";
import type { MasterImportResult, Page } from "@/types/master";

type DoctorRow = {
  id: string;
  name: string;
  doctor_category?: string;
  phone?: string | null;
  city?: string | null;
  is_active: boolean;
};

type GeotagItem = {
  id: string;
  doctor_id: string;
  doctor_name: string;
  clinic_name: string | null;
  location_type: string;
  address: string | null;
  city: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  location_verification_status: string | null;
  location_review_notes: string | null;
};

type DoctorCall = {
  id: string;
  doctor_name: string | null;
  user_name: string | null;
  call_date: string;
  call_type: string;
  products_discussed: string | null;
  pob_amount: string | number;
  notes: string | null;
};

type ChamberSchedule = {
  id: string;
  practice_location_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  frequency: string;
};

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const today = () => new Date().toLocaleDateString("en-CA");

export default function DoctorCorePage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [tab, setTab] = useState<"doctors" | "geotags" | "calls">("doctors");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "core" | "non_core">("all");
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorRow | null>(null);
  const [actionMode, setActionMode] = useState<"call" | "camp" | "brf" | "geotag" | "chambers" | "edit" | null>(null);
  const [selectedChamberId, setSelectedChamberId] = useState<string | null>(null);
  const [editingChamberId, setEditingChamberId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editCategory, setEditCategory] = useState<"core" | "non_core">("core");
  const [chamberType, setChamberType] = useState("personal_chamber");
  const [chamberCity, setChamberCity] = useState("");
  const [chamberPrimary, setChamberPrimary] = useState(false);
  const [schedDay, setSchedDay] = useState(0);
  const [schedStart, setSchedStart] = useState("10:00");
  const [schedEnd, setSchedEnd] = useState("13:00");
  const [geotagDays, setGeotagDays] = useState("Mon - Sat");
  const [geotagStart, setGeotagStart] = useState("09:30");
  const [geotagEnd, setGeotagEnd] = useState("13:00");

  // Call form
  const [callDate, setCallDate] = useState(today());
  const [callType, setCallType] = useState<"in_person" | "phone" | "campaign">("in_person");
  const [productsDiscussed, setProductsDiscussed] = useState("");
  const [samplesGiven, setSamplesGiven] = useState("");
  const [callPob, setCallPob] = useState("0");
  const [callNotes, setCallNotes] = useState("");

  // Camp form (9 CAMP Details fields)
  const [campDate, setCampDate] = useState(today());
  const [campVenue, setCampVenue] = useState("");
  const [campStart, setCampStart] = useState("09:30");
  const [campEnd, setCampEnd] = useState("13:30");
  const [campPatients, setCampPatients] = useState("0");
  const [campRx, setCampRx] = useState("0");
  const [campPts, setCampPts] = useState("0");
  const [campPob, setCampPob] = useState("0");

  // BRF form
  const [brfPurpose, setBrfPurpose] = useState("");
  const [brfAmount, setBrfAmount] = useState("0");
  const [brfExpected, setBrfExpected] = useState("0");
  const [brfRemarks, setBrfRemarks] = useState("");

  // Geotag form
  const [clinicName, setClinicName] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");

  const doctors = useQuery({
    queryKey: ["doctors-all", search],
    queryFn: () => api<Page<DoctorRow>>(pageUrl("/doctors", { size: 200, search: search || undefined })),
  });

  const geotags = useQuery({
    queryKey: ["doctor-geotags-queue"],
    queryFn: () => api<GeotagItem[]>("/doctor-practice-locations/geotags/queue"),
  });

  const calls = useQuery({
    queryKey: ["doctor-calls"],
    queryFn: () => api<DoctorCall[]>("/doctor-calls"),
  });

  const submitCall = useMutation({
    mutationFn: () =>
      api("/doctor-calls", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: selectedDoctor?.id,
          call_date: callDate,
          call_type: callType,
          products_discussed: productsDiscussed || null,
          samples_given: samplesGiven || null,
          pob_amount: Number(callPob || 0),
          notes: callNotes || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-calls"] });
      setActionMode(null);
      setProductsDiscussed("");
      setSamplesGiven("");
      setCallNotes("");
      toast({ title: "Doctor call saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const submitCamp = useMutation({
    mutationFn: () =>
      api("/doctor-camps", {
        method: "POST",
        body: JSON.stringify({
          camp_date: campDate,
          doctor_id: selectedDoctor?.id,
          doctor_name: selectedDoctor?.name ?? "",
          venue: campVenue,
          start_time: campStart,
          end_time: campEnd,
          patients_attended: Number(campPatients || 0),
          prescriptions_generated: Number(campRx || 0),
          business_generated_pts: Number(campPts || 0),
          pob_amount: Number(campPob || 0),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-camps"] });
      setActionMode(null);
      setCampVenue("");
      toast({ title: "Campaign saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const submitBrf = useMutation({
    mutationFn: () =>
      api("/doctor-brfs", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: selectedDoctor?.id,
          brf_date: today(),
          purpose: brfPurpose,
          requested_amount: Number(brfAmount || 0),
          expected_business: Number(brfExpected || 0),
          remarks: brfRemarks || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-brfs"] });
      setActionMode(null);
      setBrfPurpose("");
      setBrfRemarks("");
      toast({ title: "BRF submitted", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const addGeotag = useMutation({
    mutationFn: async () => {
      const created = await api<{ id: string }>("/doctor-practice-locations", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: selectedDoctor?.id,
          location_type: actionMode === "chambers" ? chamberType : "clinic",
          clinic_name: clinicName || "Chamber",
          address: address || null,
          city: chamberCity || null,
          is_primary: actionMode === "chambers" ? chamberPrimary : false,
          latitude: lat ? Number(lat) : null,
          longitude: lng ? Number(lng) : null,
          location_source: lat && lng ? "gps" : "manual",
          location_verification_status: lat && lng ? "pending" : "unverified",
        }),
      });
      if (created?.id && geotagStart && geotagEnd) {
        const dows =
          geotagDays === "Daily (Mon - Sun)"
            ? [0, 1, 2, 3, 4, 5, 6]
            : geotagDays === "Mon - Fri"
              ? [0, 1, 2, 3, 4]
              : geotagDays === "Mon, Wed, Fri"
                ? [0, 2, 4]
                : geotagDays === "Tue, Thu, Sat"
                  ? [1, 3, 5]
                  : geotagDays === "Sat - Sun"
                    ? [5, 6]
                    : [0, 1, 2, 3, 4, 5];
        await Promise.all(
          dows.map((dow) =>
            api("/doctor-practice-schedules", {
              method: "POST",
              body: JSON.stringify({
                practice_location_id: created.id,
                day_of_week: dow,
                start_time: geotagStart,
                end_time: geotagEnd,
                frequency: "weekly",
              }),
            })
          )
        );
      }
      return created;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-geotags-queue"] });
      qc.invalidateQueries({ queryKey: ["doctor-chambers", selectedDoctor?.id] });
      if (actionMode !== "chambers") setActionMode(null);
      setClinicName("");
      setAddress("");
      setChamberCity("");
      setLat("");
      setLng("");
      toast({ title: actionMode === "chambers" ? "Chamber added" : "Geotag added (pending approval)", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const chambersQ = useQuery({
    queryKey: ["doctor-chambers", selectedDoctor?.id],
    queryFn: () => api<Page<GeotagItem & { is_primary?: boolean }>>(pageUrl(`/doctor-practice-locations/by-doctor/${selectedDoctor!.id}`, { size: 50 })),
    enabled: Boolean(selectedDoctor?.id && actionMode === "chambers"),
  });

  const schedulesQ = useQuery({
    queryKey: ["chamber-schedules", selectedChamberId],
    queryFn: () => api<Page<ChamberSchedule>>(pageUrl(`/doctor-practice-schedules/by-location/${selectedChamberId!}`, { size: 50 })),
    enabled: Boolean(selectedChamberId && actionMode === "chambers"),
  });

  const addSchedule = useMutation({
    mutationFn: () =>
      api("/doctor-practice-schedules", {
        method: "POST",
        body: JSON.stringify({
          practice_location_id: selectedChamberId,
          day_of_week: schedDay,
          start_time: schedStart,
          end_time: schedEnd,
          frequency: "weekly",
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["chamber-schedules", selectedChamberId] });
      toast({ title: "Chamber schedule added", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const reviewGeotag = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve-geotag" | "reject-geotag" }) =>
      api(`/doctor-practice-locations/${id}/${action}`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-geotags-queue"] });
      toast({ title: "Geotag status updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const updateDoctor = useMutation({
    mutationFn: () =>
      api(`/doctors/${selectedDoctor!.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          phone: editPhone.trim() || null,
          city: editCity.trim() || null,
          doctor_category: editCategory,
          is_active: editActive,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctors-all"] });
      setActionMode(null);
      toast({ title: "Doctor updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const updateChamber = useMutation({
    mutationFn: () =>
      api(`/doctor-practice-locations/${editingChamberId!}`, {
        method: "PATCH",
        body: JSON.stringify({
          clinic_name: clinicName || null,
          location_type: chamberType,
          address: address || null,
          city: chamberCity || null,
          latitude: lat ? Number(lat) : null,
          longitude: lng ? Number(lng) : null,
          is_primary: chamberPrimary,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-chambers", selectedDoctor?.id] });
      qc.invalidateQueries({ queryKey: ["doctor-geotags-queue"] });
      setEditingChamberId(null);
      setClinicName("");
      setAddress("");
      setChamberCity("");
      setLat("");
      setLng("");
      setChamberPrimary(false);
      toast({ title: "Chamber updated", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  async function resolveAddressFromCoords(latitude: number, longitude: number) {
    try {
      const res = await api<{ address?: string | null; city?: string | null }>(
        `/geofence/reverse-geocode?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`
      );
      if (res.address) setAddress(res.address);
      if (res.city) setChamberCity(res.city);
    } catch {
      // keep manual address if reverse geocode fails
    }
  }

  async function fillGps() {
    try {
      const pos = await captureLocation();
      setLat(String(pos.latitude));
      setLng(String(pos.longitude));
      await resolveAddressFromCoords(pos.latitude, pos.longitude);
    } catch {
      toast({ title: "Could not get GPS", tone: "error" });
    }
  }

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Doctors</h1>
            <p className="text-sm text-muted-foreground">Core &amp; Non-Core Doctors, Call, OPD Camp, Meeting, BRF, and Geotagging Approval.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import CSV / Excel
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                downloadMasterFile("doctors", "export")
                  .then(() => toast({ title: "Doctors CSV export started", tone: "success" }))
                  .catch((error) => toast({ title: "Export failed", description: error instanceof Error ? error.message : "Error", tone: "error" }))
              }
            >
              <Download size={15} /> Export CSV
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                downloadMasterFile("doctors", "export_xlsx")
                  .then(() => toast({ title: "Doctors Excel export started", tone: "success" }))
                  .catch((error) => toast({ title: "Export failed", description: error instanceof Error ? error.message : "Error", tone: "error" }))
              }
            >
              <Download size={15} /> Export Excel
            </Button>
            <Link href="/retailer-visits/new">
              <Button variant="secondary">+ Retailer Visit</Button>
            </Link>
            <Link href="/master-requests">
              <Button variant="secondary">+ Request New Doctor</Button>
            </Link>
            <Link href="/admin/master-requests">
              <Button variant="secondary">Master Approvals</Button>
            </Link>
            <Button variant={tab === "doctors" ? "primary" : "secondary"} onClick={() => setTab("doctors")}>
              All Doctors ({doctors.data?.total ?? 0})
            </Button>
            <Button variant={tab === "geotags" ? "primary" : "secondary"} onClick={() => setTab("geotags")}>
              Geotag Approval ({geotags.data?.length ?? 0})
            </Button>
            <Button variant={tab === "calls" ? "primary" : "secondary"} onClick={() => setTab("calls")}>
              Call Log ({calls.data?.length ?? 0})
            </Button>
          </div>
        </div>

        {actionMode && selectedDoctor && (
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="font-medium">
                {actionMode === "call" && `Log Call — ${selectedDoctor.name}`}
                {actionMode === "camp" && `Create OPD Camp — ${selectedDoctor.name}`}
                {actionMode === "brf" && `Submit BRF — ${selectedDoctor.name}`}
                {actionMode === "geotag" && `Add Geotag Location — ${selectedDoctor.name}`}
                {actionMode === "chambers" && `Multiple Chambers & Schedules — ${selectedDoctor.name}`}
                {actionMode === "edit" && `Edit Doctor — ${selectedDoctor.name}`}
              </div>
              <Button variant="secondary" onClick={() => { setActionMode(null); setSelectedChamberId(null); setEditingChamberId(null); }}>Close</Button>
            </div>

            {actionMode === "edit" && (
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="text-sm">Doctor Name<input value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Phone<input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">City<input value={editCity} onChange={(e) => setEditCity(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Category
                  <select value={editCategory} onChange={(e) => setEditCategory(e.target.value as "core" | "non_core")} className="mt-1 w-full rounded border px-2 py-1">
                    <option value="core">Core Doctor</option>
                    <option value="non_core">Non-Core Doctor</option>
                  </select>
                </label>
                <label className="text-sm">Status
                  <select value={editActive ? "active" : "inactive"} onChange={(e) => setEditActive(e.target.value === "active")} className="mt-1 w-full rounded border px-2 py-1">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <div className="sm:col-span-4">
                  <Button onClick={() => updateDoctor.mutate()} disabled={!editName.trim() || updateDoctor.isPending}>
                    {updateDoctor.isPending ? "Saving..." : "Save Doctor"}
                  </Button>
                </div>
              </div>
            )}

            {actionMode === "call" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">Date<input type="date" value={callDate} onChange={(e) => setCallDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Call Type
                  <select value={callType} onChange={(e) => setCallType(e.target.value as "in_person" | "phone" | "campaign")} className="mt-1 w-full rounded border px-2 py-1">
                    <option value="in_person">In Person</option>
                    <option value="phone">Phone</option>
                    <option value="campaign">Campaign</option>
                  </select>
                </label>
                <label className="text-sm">POB Amount (Rs.)<input type="number" value={callPob} onChange={(e) => setCallPob(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Products Discussed<input value={productsDiscussed} onChange={(e) => setProductsDiscussed(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Samples Given<input value={samplesGiven} onChange={(e) => setSamplesGiven(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Notes<input value={callNotes} onChange={(e) => setCallNotes(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <div className="sm:col-span-3">
                  <Button onClick={() => submitCall.mutate()} disabled={submitCall.isPending}>Save Call</Button>
                </div>
              </div>
            )}

            {actionMode === "camp" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">1. Camp Date<input type="date" value={campDate} onChange={(e) => setCampDate(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">2. Doctor Name<input value={selectedDoctor.name} disabled className="mt-1 w-full rounded border bg-muted px-2 py-1" /></label>
                <label className="text-sm">3. Place / Venue<input value={campVenue} onChange={(e) => setCampVenue(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">4. Start Time<input type="time" value={campStart} onChange={(e) => setCampStart(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">5. End Time<input type="time" value={campEnd} onChange={(e) => setCampEnd(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">6. Patients Attended<input type="number" value={campPatients} onChange={(e) => setCampPatients(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">7. Prescriptions Generated<input type="number" value={campRx} onChange={(e) => setCampRx(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">8. Business Generated (PTS) Rs.<input type="number" value={campPts} onChange={(e) => setCampPts(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">9. POB Amount (if any) Rs.<input type="number" value={campPob} onChange={(e) => setCampPob(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <div className="sm:col-span-3">
                  <Button onClick={() => submitCamp.mutate()} disabled={!campVenue || submitCamp.isPending}>Save OPD Camp</Button>
                </div>
              </div>
            )}

            {actionMode === "brf" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">Purpose<input value={brfPurpose} onChange={(e) => setBrfPurpose(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Requested Amount (Rs.)<input type="number" value={brfAmount} onChange={(e) => setBrfAmount(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Expected Business (Rs.)<input type="number" value={brfExpected} onChange={(e) => setBrfExpected(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm sm:col-span-3">Remarks<input value={brfRemarks} onChange={(e) => setBrfRemarks(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <div className="sm:col-span-3">
                  <Button onClick={() => submitBrf.mutate()} disabled={!brfPurpose || submitBrf.isPending}>Submit BRF</Button>
                </div>
              </div>
            )}

            {actionMode === "geotag" && (
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="text-sm">Clinic / Chamber Name<input value={clinicName} onChange={(e) => setClinicName(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Address<input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Latitude<input value={lat} onChange={(e) => setLat(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Longitude<input value={lng} onChange={(e) => setLng(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Clinic Days
                  <select value={geotagDays} onChange={(e) => setGeotagDays(e.target.value)} className="mt-1 w-full rounded border px-2 py-1">
                    <option value="Mon - Sat">Mon - Sat</option>
                    <option value="Mon - Fri">Mon - Fri</option>
                    <option value="Daily (Mon - Sun)">Daily (Mon - Sun)</option>
                    <option value="Mon, Wed, Fri">Mon, Wed, Fri</option>
                    <option value="Tue, Thu, Sat">Tue, Thu, Sat</option>
                    <option value="Sat - Sun">Sat - Sun</option>
                  </select>
                </label>
                <label className="text-sm">Clinic Start Time<input type="time" value={geotagStart} onChange={(e) => setGeotagStart(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <label className="text-sm">Clinic End Time<input type="time" value={geotagEnd} onChange={(e) => setGeotagEnd(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" /></label>
                <div className="flex gap-2 sm:col-span-4">
                  <Button variant="secondary" onClick={fillGps}>Use My GPS</Button>
                  <Button
                    variant="secondary"
                    disabled={!lat || !lng}
                    onClick={() => resolveAddressFromCoords(Number(lat), Number(lng))}
                  >
                    Fetch Address
                  </Button>
                  <Button onClick={() => addGeotag.mutate()} disabled={!lat || !lng || addGeotag.isPending}>Save Geotag</Button>
                </div>
              </div>
            )}

            {actionMode === "chambers" && (
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b bg-slate-50 text-[11px] uppercase text-slate-500">
                        <th className="px-2 py-2">Chamber / Clinic</th>
                        <th className="px-2 py-2">Type</th>
                        <th className="px-2 py-2">Address / City</th>
                        <th className="px-2 py-2">Coordinates</th>
                        <th className="px-2 py-2">Verification</th>
                        <th className="px-2 py-2">Schedules</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(chambersQ.data?.items ?? []).map((ch) => (
                        <tr key={ch.id} className="border-b">
                          <td className="px-2 py-2 font-medium text-slate-900">
                            {ch.clinic_name || "Chamber"}{" "}
                            {ch.is_primary && (
                              <span className="ml-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">Primary</span>
                            )}
                          </td>
                          <td className="px-2 py-2 capitalize">{ch.location_type.replace("_", " ")}</td>
                          <td className="px-2 py-2">{[ch.address, ch.city].filter(Boolean).join(", ") || "—"}</td>
                          <td className="px-2 py-2 font-mono">{ch.latitude != null ? `${ch.latitude}, ${ch.longitude}` : "—"}</td>
                          <td className="px-2 py-2 capitalize">{ch.location_verification_status || "unverified"}</td>
                          <td className="px-2 py-2">
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant={selectedChamberId === ch.id ? "primary" : "secondary"}
                                onClick={() => setSelectedChamberId(selectedChamberId === ch.id ? null : ch.id)}
                              >
                                {selectedChamberId === ch.id ? "Hide Timings" : "Timings"}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setEditingChamberId(ch.id);
                                  setClinicName(ch.clinic_name ?? "");
                                  setChamberType(ch.location_type || "personal_chamber");
                                  setChamberCity(ch.city ?? "");
                                  setAddress(ch.address ?? "");
                                  setLat(ch.latitude != null ? String(ch.latitude) : "");
                                  setLng(ch.longitude != null ? String(ch.longitude) : "");
                                  setChamberPrimary(Boolean(ch.is_primary));
                                }}
                              >
                                Edit
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {(chambersQ.data?.items ?? []).length === 0 && (
                        <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">No chambers added yet for this doctor.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {selectedChamberId && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-800">Chamber Visiting Timings</div>
                    <div className="flex flex-wrap gap-2">
                      {(schedulesQ.data?.items ?? []).map((s) => (
                        <span key={s.id} className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs">
                          <strong>{DAYS[s.day_of_week] ?? s.day_of_week}</strong>: {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
                        </span>
                      ))}
                      {(schedulesQ.data?.items ?? []).length === 0 && (
                        <span className="text-xs text-slate-500">No timings configured yet.</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-end gap-2 pt-1">
                      <select value={schedDay} onChange={(e) => setSchedDay(Number(e.target.value))} className="rounded border bg-white px-2 py-1 text-xs">
                        {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                      </select>
                      <input type="time" value={schedStart} onChange={(e) => setSchedStart(e.target.value)} className="rounded border px-2 py-1 text-xs" />
                      <input type="time" value={schedEnd} onChange={(e) => setSchedEnd(e.target.value)} className="rounded border px-2 py-1 text-xs" />
                      <Button size="sm" onClick={() => addSchedule.mutate()} disabled={addSchedule.isPending}>+ Add Timing</Button>
                    </div>
                  </div>
                )}

                <div className="border-t pt-3">
                  <div className="mb-2 text-xs font-semibold uppercase text-slate-500">
                    {editingChamberId ? "Edit Chamber / Practice Location" : "Add Another Chamber / Practice Location"}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs">Chamber / Clinic Name<input value={clinicName} onChange={(e) => setClinicName(e.target.value)} placeholder="e.g. City Clinic / Apollo Chamber" className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                    <label className="text-xs">Type
                      <select value={chamberType} onChange={(e) => setChamberType(e.target.value)} className="mt-1 w-full rounded border bg-white px-2 py-1.5 text-xs">
                        <option value="personal_chamber">Personal Chamber</option>
                        <option value="clinic">Clinic</option>
                        <option value="nursing_home">Nursing Home</option>
                        <option value="diagnostic_centre">Diagnostic Centre</option>
                        <option value="retailer_chamber">Retailer Chamber</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="text-xs">City<input value={chamberCity} onChange={(e) => setChamberCity(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                    <label className="text-xs sm:col-span-2">Address<input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs">Latitude<input value={lat} onChange={(e) => setLat(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                      <label className="text-xs">Longitude<input value={lng} onChange={(e) => setLng(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5 text-xs" /></label>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={chamberPrimary} onChange={(e) => setChamberPrimary(e.target.checked)} />
                      Primary Chamber
                    </label>
                    <Button size="sm" variant="secondary" onClick={fillGps}>Use My GPS</Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!lat || !lng}
                      onClick={() => resolveAddressFromCoords(Number(lat), Number(lng))}
                    >
                      Fetch Address
                    </Button>
                    {editingChamberId ? (
                      <>
                        <Button size="sm" onClick={() => updateChamber.mutate()} disabled={!clinicName || updateChamber.isPending}>
                          {updateChamber.isPending ? "Saving..." : "Save Chamber"}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingChamberId(null);
                            setClinicName("");
                            setAddress("");
                            setChamberCity("");
                            setLat("");
                            setLng("");
                            setChamberPrimary(false);
                          }}
                        >
                          Cancel Edit
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => addGeotag.mutate()} disabled={!clinicName || addGeotag.isPending}>+ Add Chamber</Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>
        )}

        {tab === "doctors" && (
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "all", label: "All Doctors" },
                    { key: "core", label: "Core Doctors" },
                    { key: "non_core", label: "Non-Core Doctors" },
                  ] as const
                ).map((c) => (
                  <Button
                    key={c.key}
                    variant={categoryFilter === c.key ? "primary" : "secondary"}
                    onClick={() => setCategoryFilter(c.key)}
                  >
                    {c.label}
                  </Button>
                ))}
              </div>
              <input
                placeholder="Search doctors..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-64 rounded border px-3 py-1.5 text-sm"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 pr-3">Doctor Name</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Phone</th>
                    <th className="py-2 pr-3">City</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Actions (Call / Visit / OPD Camp / Meeting / BRF / Chambers / Geotag / Retailer / Edit)</th>
                  </tr>
                </thead>
                <tbody>
                  {(doctors.data?.items ?? [])
                    .filter((d) => categoryFilter === "all" || (d.doctor_category || "core") === categoryFilter)
                    .map((d) => (
                    <tr key={d.id} className="border-b">
                      <td className="py-2 pr-3 font-medium">{d.name}</td>
                      <td className="py-2 pr-3">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${(d.doctor_category || "core") === "core" ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-700"}`}>
                          {(d.doctor_category || "core") === "core" ? "Core" : "Non-Core"}
                        </span>
                      </td>
                      <td className="py-2 pr-3">{d.phone || "-"}</td>
                      <td className="py-2 pr-3">{d.city || "-"}</td>
                      <td className="py-2 pr-3">{d.is_active ? "Active" : "Inactive"}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <Button variant="secondary" onClick={() => { setSelectedDoctor(d); setActionMode("call"); }}>Call</Button>
                          <Link href={`/doctor-visits?doctor_id=${d.id}`}>
                            <Button variant="secondary">Doctor Visit</Button>
                          </Link>
                          <Button variant="secondary" onClick={() => { setSelectedDoctor(d); setActionMode("camp"); }}>OPD Camp</Button>
                          <Link href={`/meetings?doctor_id=${d.id}`}>
                            <Button variant="secondary">Meeting</Button>
                          </Link>
                          <Link href={`/campaign-qr?doctor_id=${d.id}`}>
                            <Button variant="secondary">Campaign QR</Button>
                          </Link>
                          <Button variant="secondary" onClick={() => { setSelectedDoctor(d); setActionMode("brf"); }}>BRF</Button>
                          <Button variant="secondary" onClick={() => { setSelectedDoctor(d); setSelectedChamberId(null); setEditingChamberId(null); setActionMode("chambers"); }}>Chambers</Button>
                          <Button variant="secondary" onClick={() => { setSelectedDoctor(d); setActionMode("geotag"); }}>+ Geotag</Button>
                          <Link href={`/retailer-visits/new?doctor_id=${d.id}`}>
                            <Button variant="secondary">Retailer Visit</Button>
                          </Link>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setSelectedDoctor(d);
                              setEditName(d.name);
                              setEditPhone(d.phone ?? "");
                              setEditCity(d.city ?? "");
                              setEditCategory((d.doctor_category === "non_core" ? "non_core" : "core"));
                              setEditActive(d.is_active);
                              setActionMode("edit");
                            }}
                          >
                            Edit
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(doctors.data?.items ?? []).length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No doctors found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {tab === "geotags" && (
          <Card className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 pr-3">Doctor</th>
                    <th className="py-2 pr-3">Clinic / Location</th>
                    <th className="py-2 pr-3">Lat / Lng</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Approval</th>
                  </tr>
                </thead>
                <tbody>
                  {(geotags.data ?? []).map((g) => (
                    <tr key={g.id} className="border-b">
                      <td className="py-2 pr-3 font-medium">{g.doctor_name}</td>
                      <td className="py-2 pr-3">{g.clinic_name || g.location_type} {g.city ? `(${g.city})` : ""}</td>
                      <td className="py-2 pr-3">{g.latitude}, {g.longitude}</td>
                      <td className="py-2 pr-3">{g.location_verification_status || "unverified"}</td>
                      <td className="py-2">
                        <div className="flex gap-1.5">
                          <Button onClick={() => reviewGeotag.mutate({ id: g.id, action: "approve-geotag" })}>Approve</Button>
                          <Button variant="secondary" onClick={() => reviewGeotag.mutate({ id: g.id, action: "reject-geotag" })}>Reject</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(geotags.data ?? []).length === 0 && (
                    <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No doctor geotags found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {tab === "calls" && (
          <Card className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Doctor</th>
                    <th className="py-2 pr-3">MR</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Products</th>
                    <th className="py-2">POB (Rs.)</th>
                  </tr>
                </thead>
                <tbody>
                  {(calls.data ?? []).map((c) => (
                    <tr key={c.id} className="border-b">
                      <td className="py-2 pr-3">{c.call_date}</td>
                      <td className="py-2 pr-3 font-medium">{c.doctor_name || "-"}</td>
                      <td className="py-2 pr-3">{c.user_name || "-"}</td>
                      <td className="py-2 pr-3">{c.call_type}</td>
                      <td className="py-2 pr-3">{c.products_discussed || "-"}</td>
                      <td className="py-2">{c.pob_amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
      <MasterImportDialog
        master="doctors"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImportSuccess={(result: MasterImportResult) => {
          qc.invalidateQueries({ queryKey: ["doctors-all"] });
          toast({ title: "Import complete", description: `${result.created ?? 0} created, ${result.updated ?? 0} updated`, tone: "success" });
        }}
      />
    </AppShell>
  );
}
