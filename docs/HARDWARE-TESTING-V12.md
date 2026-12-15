# Concorde Stock V1.2 — Physical Hardware & Mobile Testing Guide

Use this checklist to validate the **Yuhengda YHD-1100LB / EHD 1100LB** 1D laser barcode reader, dual-format labels (`QR + Code 128`), and mobile phone cameras (iPhone & Android) on the staging/preview build.

> **Important:** Until Vercel Preview is connected to a dedicated **Staging Supabase project**, perform write tests (Receive, Put-Away, Pick, Return) only on test data you are willing to keep, because `movement` records are append-only.

---

## 1. YHD-1100LB / EHD 1100LB Hardware Setup & Verification

1. **Confirm model & mode:** Check the label on the underside of the scanner. The YHD-1100LB is a **1D laser** reader — it scans the **Code 128 linear barcode** at the bottom of V1.2 dual-format labels (it cannot read 2D QR codes).
2. **Scanner configuration (from its printed manual):**
   - Interface mode: **Keyboard HID** (Bluetooth HID for iPhone/Android/PC, 2.4 GHz USB dongle, or wired USB).
   - Suffix: **CR / Enter** enabled (required so the app knows each burst has ended).
   - Symbology: **Code 128** enabled (default ON).
3. **Open Settings → Scanner & Hardware:**
   - Navigate to `/fr/settings` (or `/ar/settings`) and scroll to **Lecteurs codes-barres et matériel (YHD-1100LB / HID)**.
   - Click **Imprimer le test** to print the sample Code 128 test strip (`CE-CHR-000412` and `LOC-A-R03-L2-S4`).
   - Click **Activer l'écoute HID** and pull the scanner trigger on `CE-CHR-000412`.
4. **Verify expected diagnostics output:**
   - Status badge switches from *En attente d'un scan HID* to **Entrée HID détectée (1 scan)**.
   - Resolved code shows **`CE-CHR-000412`** with green check icon and measured `ms/char` speed (typically `5–35 ms/char`).
   - **French AZERTY PC check:** If the raw string reads `CE)CHR)ààà'&é`, confirm the **AZERTY corrigé** amber badge appears and the resolved code is still **`CE-CHR-000412`**. (Keep layout compensation on **Automatique**.)
   - If scans split across lines or fail to trigger over Bluetooth on an older phone, raise **Délai max entre touches (ms)** from `80` to `120` ms.

---

## 2. Dual-Format Label Print & Readability Check

1. Open `/fr/labels?codes=CE-CHR-000377` (or click **Imprimer l'étiquette** on any unit detail page).
2. Test both dual formats on your thermal label printer (300 dpi recommended):
   - **`70 × 35 mm · QR + Code 128`** *(recommended for 1D laser scanners — wider bars and full 10× quiet zones)*
   - **`50 × 25 mm · QR + Code 128`** *(compact; verify your 1D laser reads reliably at 10–25 cm distance before bulk printing)*
3. Verify **all three** scan paths resolve to the exact same unit:
   - YHD-1100LB 1D laser on the Code 128 bars → `CE-CHR-000377`
   - iPhone / Android camera on the QR code → `CE-CHR-000377`
   - iPhone / Android camera on the Code 128 bars (covering the QR) → `CE-CHR-000377`

---

## 3. Physical Testing Matrix

| Device / Setup | Route | Test Steps | Pass Criteria |
| --- | --- | --- | --- |
| **Windows PC + YHD-1100LB** (USB dongle + Bluetooth) | `/fr/settings`, `/fr/w/scan` | Scan printed `CE-…` and `LOC-…` labels; test rapid 10-scan burst | 100% resolved; AZERTY auto-fixed if applicable; duplicate within 3s ignored |
| **iPhone Safari** (HTTPS via Preview or `npm run tunnel`) | `/fr/w/scan` | Scan QR, then cover QR and scan Code 128; test `?debug=1` | `decoder: wasm (qr_code, code_128, code_39)`, green/red full-screen flash + audio beep |
| **iPhone PWA** (Add to Home Screen) | `/fr/w/scan` | Lock screen → unlock → return to app | Camera resumes cleanly without freeze; no infinite restart loop |
| **iPhone + YHD-1100LB** (Bluetooth HID) | `/fr/w/scan` | Scan unit label while viewfinder is open | Badge shows *Lecteur HID détecté*, opens `/w/scan/ok?code=…` with 1 movement max |
| **Android Chrome & PWA** | `/fr/w/scan` & `/ar/w/scan` | Scan QR + Code 128; test Torch toggle & Switch Camera; verify RTL layout | Native `BarcodeDetector` (or `wasm` fallback) reads both formats; vibration fires |
| **Android + YHD-1100LB** (Bluetooth HID) | `/fr/w/scan` | Scan unit → scan slot label | Put-away records exactly 1 `movement` row (verified on `/units/<code>` timeline) |
