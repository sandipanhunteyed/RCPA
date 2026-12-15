# RCPA MR Field Mobile App (`mobile/`)

Standalone **MR-only** React Native (Expo) mobile application connected directly to the live RCPA backend (`https://rcpa-backend.onrender.com/api`).

## Features for Medical Representatives (MR)
- **Home & STP**: GPS Attendance Punch-In / Punch-Out, Today's Daily Tour Plan (STP), Monthly Targets, and Quick Actions.
- **Doctors**: Search doctors, log Doctor Calls (products discussed, samples, POB), GPS Geotag new clinics with timings, and jump straight to Retailer Visit.
- **Retailer Visits (RCPA)**: GPS Check-in, Product Observation (stock, monthly sale, order qty with auto-filled PTR/MRP), Doctor Reference, and Visit Submission.
- **Field Ops**: Nearby GPS Doctors & Chemists scanner, Reminders (mark done), and Recent Orders.
- **HR & End-of-Day DCR**: Consolidated DCR counts, TA/Expense claim submission, Quick Leave request, and Sign Out.

## Run Locally on Your Phone (Expo Go)
```bash
cd mobile
npm install
npx expo start
```
Scan the QR code with **Expo Go** (Android/iOS) and sign in with an MR account (for example: `rohan@assentus.com` / `Rohan@123`).

## Optional Custom API URL
Set `EXPO_PUBLIC_API_URL` in `mobile/.env` if pointing to a local backend (default is `https://rcpa-backend.onrender.com/api`).
