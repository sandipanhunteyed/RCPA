"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Clock, FileSpreadsheet, FileText, MapPin, PhoneCall, Stethoscope, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api, getDeviceImei, pageUrl } from "@/lib/api";
import { fetchMyAttendance } from "@/lib/attendanceApi";
import { captureLocation } from "@/lib/geo";
import type { Page } from "@/types/master";

type DoctorOption = { id: string; name: string };
const today = () => new Date().toLocaleDateString("en-CA");

export function MrFieldActionsPanel() {
  const qc = useQueryClient();
  const [activeTool, setActiveTool] = useState<"call" | "camp" | "brf" | "geotag" | null>(null);
  const deviceId = getDeviceImei();

  // Shared Doctor selector
  const [doctorId, setDoctorId] = useState("");
  const [doctorName, setDoctorName] = useState("");

  // Call state
  const [callType, setCallType] = useState<"in_person" | "phone" | "campaign">("in_person");
  const [productsDiscussed, setProductsDiscussed] = useState("");
  const [samplesGiven, setSamplesGiven] = useState("");
  const [callPob, setCallPob] = useState("0");
  const [callNotes, setCallNotes] = useState("");

  // Camp state (9 fields)
  const [campDate, setCampDate] = useState(today());
  const [campVenue, setCampVenue] = useState("");
  const [campStart, setCampStart] = useState("09:30");
  const [campEnd, setCampEnd] = useState("13:30");
  const [campPatients, setCampPatients] = useState("0");
  const [campRx, setCampRx] = useState("0");
  const [campPts, setCampPts] = useState("0");
  const [campPob, setCampPob] = useState("0");

  // BRF state
  const [brfPurpose, setBrfPurpose] = useState("");
  const [brfAmount, setBrfAmount] = useState("0");
  const [brfExpected, setBrfExpected] = useState("0");
  const [brfRemarks, setBrfRemarks] = useState("");

  // Geotag state
  const [clinicName, setClinicName] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");

  const doctors = useQuery({
    queryKey: ["mr-visit-doctors"],
    queryFn: () => api<Page<DoctorOption>>(pageUrl("/doctors", { size: 200 })),
  });
  const attendance = useQuery({
    queryKey: ["my-attendance"],
    queryFn: () => fetchMyAttendance({ size: 5 }),
  });
  const lockInfo = useQuery({
    queryKey: ["attendance-lock"],
    queryFn: () =>
      api<{
        attendance_lock_enabled: boolean;
        attendance_lock_time: string;
        is_currently_locked: boolean;
      }>("/attendance/lock-settings"),
  });

  const latestAtt = attendance.data?.items[0];
  const punchedToday = latestAtt?.attendance_date === today() && Boolean(latestAtt?.punch_in_at);

  function selectDoctor(id: string) {
    setDoctorId(id);
    const found = (doctors.data?.items ?? []).find((d) => d.id === id);
    if (found) setDoctorName(found.name);
  }

  const saveCall = useMutation({
    mutationFn: () =>
      api("/doctor-calls", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: doctorId,
          call_date: today(),
          call_type: callType,
          products_discussed: productsDiscussed || null,
          samples_given: samplesGiven || null,
          pob_amount: Number(callPob || 0),
          notes: callNotes || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-calls"] });
      setActiveTool(null);
      setProductsDiscussed("");
      setSamplesGiven("");
      setCallNotes("");
      toast({ title: "Doctor call recorded", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const saveCamp = useMutation({
    mutationFn: () =>
      api("/doctor-camps", {
        method: "POST",
        body: JSON.stringify({
          camp_date: campDate,
          doctor_id: doctorId || null,
          doctor_name: doctorName,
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
      setActiveTool(null);
      setCampVenue("");
      toast({ title: "Campaign details saved", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const saveBrf = useMutation({
    mutationFn: () =>
      api("/doctor-brfs", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: doctorId,
          brf_date: today(),
          purpose: brfPurpose,
          requested_amount: Number(brfAmount || 0),
          expected_business: Number(brfExpected || 0),
          remarks: brfRemarks || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-brfs"] });
      setActiveTool(null);
      setBrfPurpose("");
      setBrfRemarks("");
      toast({ title: "Doctor BRF submitted", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  const saveGeotag = useMutation({
    mutationFn: () =>
      api("/doctor-practice-locations", {
        method: "POST",
        body: JSON.stringify({
          doctor_id: doctorId,
          location_type: "clinic",
          clinic_name: clinicName || "Clinic",
          address: address || null,
          latitude: Number(lat),
          longitude: Number(lng),
          location_source: "gps",
          location_verification_status: "pending",
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["doctor-geotags-queue"] });
      setActiveTool(null);
      setClinicName("");
      setAddress("");
      setLat("");
      setLng("");
      toast({ title: "Doctor geotag submitted for approval", tone: "success" });
    },
    onError: (e) => toast({ title: "Failed", description: e instanceof Error ? e.message : "Error", tone: "error" }),
  });

  async function fillGps() {
    try {
      const pos = await captureLocation();
      setLat(String(pos.latitude));
      setLng(String(pos.longitude));
    } catch {
      toast({ title: "Could not capture GPS", tone: "error" });
    }
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">
            <Clock size={14} />
            Attendance: <strong>{punchedToday ? "Punched In Today" : "Not Punched In"}</strong>
            {lockInfo.data?.attendance_lock_enabled && ` (Lock: ${lockInfo.data.attendance_lock_time} IST)`}
          </span>
          {!punchedToday && (
            <Link href="/attendance" className="font-semibold text-brand-600 hover:underline">
              Punch In Now →
            </Link>
          )}
          {deviceId && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 font-medium text-brand-700">
              Auto Device ID: <strong>{deviceId}</strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={activeTool === "call" ? "primary" : "secondary"} onClick={() => setActiveTool(activeTool === "call" ? null : "call")}>
            <PhoneCall size={14} /> Doctor Call
          </Button>
          <Button type="button" size="sm" variant={activeTool === "camp" ? "primary" : "secondary"} onClick={() => setActiveTool(activeTool === "camp" ? null : "camp")}>
            <CalendarPlus size={14} /> Campaign Doctor
          </Button>
          <Button type="button" size="sm" variant={activeTool === "brf" ? "primary" : "secondary"} onClick={() => setActiveTool(activeTool === "brf" ? null : "brf")}>
            <FileText size={14} /> Doctor BRF
          </Button>
          <Button type="button" size="sm" variant={activeTool === "geotag" ? "primary" : "secondary"} onClick={() => setActiveTool(activeTool === "geotag" ? null : "geotag")}>
            <MapPin size={14} /> Doctor Geotag
          </Button>
          <Link href="/mr-targets">
            <Button type="button" size="sm" variant="ghost"><Target size={14} /> Targets</Button>
          </Link>
          <Link href="/stock-statement">
            <Button type="button" size="sm" variant="ghost"><FileSpreadsheet size={14} /> Stock</Button>
          </Link>
        </div>
      </div>

      {activeTool && (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Stethoscope size={16} />
              <span>
                {activeTool === "call" && "Log Doctor Call"}
                {activeTool === "camp" && "Record Campaign Doctor (CAMP Details)"}
                {activeTool === "brf" && "Submit Doctor BRF"}
                {activeTool === "geotag" && "Capture Doctor Geotag (For Approval)"}
              </span>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => setActiveTool(null)}>Close</Button>
          </div>

          <div className="mb-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Doctor
              <select value={doctorId} onChange={(e) => selectDoctor(e.target.value)} className="mt-1">
                <option value="">Select Doctor...</option>
                {(doctors.data?.items ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            {activeTool === "camp" && (
              <label className="text-sm">
                Camp Doctor&apos;s Name
                <input value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Doctor Name" className="mt-1" />
              </label>
            )}
          </div>

          {activeTool === "call" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">Call Type
                <select value={callType} onChange={(e) => setCallType(e.target.value as "in_person" | "phone" | "campaign")} className="mt-1">
                  <option value="in_person">In Person</option>
                  <option value="phone">Phone</option>
                  <option value="campaign">Campaign</option>
                </select>
              </label>
              <label className="text-sm">Products Discussed<input value={productsDiscussed} onChange={(e) => setProductsDiscussed(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">POB Amount (Rs.)<input type="number" value={callPob} onChange={(e) => setCallPob(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Samples Given<input value={samplesGiven} onChange={(e) => setSamplesGiven(e.target.value)} className="mt-1" /></label>
              <label className="text-sm sm:col-span-2">Notes<input value={callNotes} onChange={(e) => setCallNotes(e.target.value)} className="mt-1" /></label>
              <div className="sm:col-span-3">
                <Button type="button" size="sm" onClick={() => saveCall.mutate()} disabled={!doctorId || saveCall.isPending}>Save Call</Button>
              </div>
            </div>
          )}

          {activeTool === "camp" && (
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="text-sm">Camp Date<input type="date" value={campDate} onChange={(e) => setCampDate(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Place / Venue<input value={campVenue} onChange={(e) => setCampVenue(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Start Time<input type="time" value={campStart} onChange={(e) => setCampStart(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">End Time<input type="time" value={campEnd} onChange={(e) => setCampEnd(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Patients Attended<input type="number" value={campPatients} onChange={(e) => setCampPatients(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Prescriptions<input type="number" value={campRx} onChange={(e) => setCampRx(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Business (PTS) Rs.<input type="number" value={campPts} onChange={(e) => setCampPts(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">POB Amount Rs.<input type="number" value={campPob} onChange={(e) => setCampPob(e.target.value)} className="mt-1" /></label>
              <div className="sm:col-span-4">
                <Button type="button" size="sm" onClick={() => saveCamp.mutate()} disabled={!doctorName || !campVenue || saveCamp.isPending}>Save Campaign</Button>
              </div>
            </div>
          )}

          {activeTool === "brf" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">Purpose<input value={brfPurpose} onChange={(e) => setBrfPurpose(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Requested Amount (Rs.)<input type="number" value={brfAmount} onChange={(e) => setBrfAmount(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Expected Business (Rs.)<input type="number" value={brfExpected} onChange={(e) => setBrfExpected(e.target.value)} className="mt-1" /></label>
              <label className="text-sm sm:col-span-3">Remarks<input value={brfRemarks} onChange={(e) => setBrfRemarks(e.target.value)} className="mt-1" /></label>
              <div className="sm:col-span-3">
                <Button type="button" size="sm" onClick={() => saveBrf.mutate()} disabled={!doctorId || !brfPurpose || saveBrf.isPending}>Submit BRF</Button>
              </div>
            </div>
          )}

          {activeTool === "geotag" && (
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="text-sm">Clinic / Chamber<input value={clinicName} onChange={(e) => setClinicName(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Address<input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Latitude<input value={lat} onChange={(e) => setLat(e.target.value)} className="mt-1" /></label>
              <label className="text-sm">Longitude<input value={lng} onChange={(e) => setLng(e.target.value)} className="mt-1" /></label>
              <div className="flex gap-2 sm:col-span-4">
                <Button type="button" size="sm" variant="secondary" onClick={fillGps}>Use My GPS</Button>
                <Button type="button" size="sm" onClick={() => saveGeotag.mutate()} disabled={!doctorId || !lat || !lng || saveGeotag.isPending}>Submit Geotag</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
