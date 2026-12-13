# Implementation Plan: Separate Deployable Interview Hub + Seamless Tracker Integration

## Goal Description
Build the **Interview Prep Hub** (`D:\PW\Interview` — 29 PDFs, `Interview Exp.docx`, `SQL Tutorials.pptm`) as a **completely separate, standalone Vite + React + Firebase project** that deploys independently (e.g., **Firebase Hosting** or **Netlify**), while integrating seamlessly into **`e:\Tracker`** at `/interview-prep` so it looks, themes, and behaves like a native page of this project.

---

## User Review Required

> [!IMPORTANT]
> **Two Things Needed From You**
> 1. **Separate Project Location**: Confirm whether you want the standalone project created at `e:\Tracker\interview-hub\` (same repo, separate `package.json` & deploy root) or `e:\InterviewHub\` (separate folder/repo).
> 2. **Firebase Config (`VITE_FIREBASE_*`)**: Share your Firebase Web App config (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) so the standalone app can connect to **Firestore** (`interview_notes`) & **Firebase Storage** (`interview-files/`) and deploy to Firebase Hosting.

> [!NOTE]
> **How Seamless Integration Works**
> - Inside `e:\Tracker`, clicking **Interview Prep Hub** (`/interview-prep`) keeps your exact **Header, Sidebar, BottomNav, and Theme**.
> - `Tracker` passes `?embedded=1&theme=light|dark&email=...` + live `window.postMessage` events to the hosted Interview Hub app, so:
>   - Switching Day/Night theme in `Tracker` updates the Interview Hub instantly.
>   - Clicking **"Open in Book Reader"** inside the Interview Hub sends `OPEN_IN_READER` via `postMessage` so it opens natively in `Tracker`'s `/reader` (with Mind Map, Cloze Blur, Summary & Audio)!
>   - Clicking **"Add Task / Log Mistake"** sends `ADD_TASK` / `ADD_MISTAKE` back to `Tracker`'s Supabase `DataContext`.

---

## Architecture Diagram

```mermaid
flowchart TB
  subgraph MainApp["e:\\Tracker (Vercel — Main App)"]
    NAV["Sidebar / MoreDrawer: Interview Prep Hub (/interview-prep)"]
    HOST["InterviewPrepEmbedPage.tsx (Theme + postMessage Bridge)"]
    READER["/reader (BookReaderPage) & DataContext (Supabase)"]
    NAV --> HOST
    HOST -- "OPEN_IN_READER / ADD_TASK / ADD_MISTAKE" --> READER
  end

  subgraph SeparateApp["Standalone Interview Hub (Firebase Hosting / Netlify)"]
    IMP["Folder Importer: D:\\PW\\Interview (29 PDFs, DOCX, PPTM)"]
    AI["AI Auto-Title, Category & Clean Markdown"]
    FB["Firebase Firestore + Firebase Storage"]
    MOCK["AI Mock Interviewer (Tech + HR) & Rapid Revision"]
    IMP --> AI --> FB
    FB --> MOCK
  end

  HOST <-- "Iframe + ?embedded=1&theme=... + postMessage" --> SeparateApp
```

---

## Proposed Changes

### Part A — Standalone Deployable Project (`interview-hub/`)
#### [NEW] `interview-hub/package.json` & `interview-hub/vite.config.ts`
- Independent React + Vite + Tailwind project with `firebase`, `pdfjs-dist`, `mammoth` (`.docx`), `jszip` (`.pptm`/`.pptx`), and `lucide-react`.
- Includes `firebase.json` / `.firebaserc` template for 1-command `firebase deploy --only hosting`.

#### [NEW] `interview-hub/src/lib/firebase.ts` & `interview-hub/src/lib/interviewStore.ts`
- Connects to Firestore (`interview_notes`) & Firebase Storage (`interview-files/`).
- Real-time `onSnapshot` listener + local folder batch extractor (`webkitdirectory`) for `D:\PW\Interview` (29 PDFs + `Interview Exp.docx` + `SQL Tutorials.pptm`).
- AI Auto-Titling & categorization (`SQL & DBMS`, `OOPs & Language`, `OS & CN`, `Interview Experiences`, `HR & Behavioral`).

#### [NEW] `interview-hub/src/App.tsx`
- Matching warm paper-white & terracotta-orange theme (syncs automatically with `Tracker`'s `light`/`dark` mode).
- Tabs: **Notes Library**, **Batch Folder Upload (`D:\PW\Interview`)**, **AI Mock Interviewer (Tech & HR)**, and **60s Rapid Revision**.
- `postMessage` bridge to send `OPEN_IN_READER`, `ADD_TASK`, and `ADD_MISTAKE` back to `Tracker` when embedded.

---

### Part B — Seamless Integration in `e:\Tracker`
#### [NEW] [InterviewPrepEmbedPage.tsx](file:///e:/Tracker/src/pages/InterviewPrepEmbedPage.tsx)
- Loads `import.meta.env.VITE_INTERVIEW_HUB_URL` (with a clean setup/fallback card if the standalone URL isn't configured yet, plus an editable local override).
- Syncs `theme` (`light`/`dark`) and `user.email` to the embedded app.
- Listens for `postMessage` events from the Interview Hub (`OPEN_IN_READER` → `navigate('/reader', ...)`, `ADD_TASK` → `addTask(...)`, `ADD_MISTAKE` → `addMistake(...)`).

#### [MODIFY] [App.tsx](file:///e:/Tracker/src/App.tsx) & [appNavigation.ts](file:///e:/Tracker/src/lib/appNavigation.ts)
- Register `/interview-prep` route in `App.tsx` and add **Interview Prep Hub** under **Coding, AI & Finance** in `appNavigation.ts`.

---

## Verification Plan

### Automated Tests
1. Run `npx tsc -b` in both `e:\Tracker` and `interview-hub/` to verify zero TypeScript errors.
2. Run `npm run build` in both projects to verify independent production builds.

### Manual Verification
1. Deploy `interview-hub/` to Firebase Hosting (or run it on its own dev/preview port) and set `VITE_INTERVIEW_HUB_URL` in `.env` / Vercel.
2. Open `/interview-prep` inside `Tracker`, import `D:\PW\Interview`, verify notes save to Firebase, toggle Light/Dark mode to confirm theme sync, and click **Open in Book Reader** to confirm it opens natively in `Tracker`'s `/reader`.
