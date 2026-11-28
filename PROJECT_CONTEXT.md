# 📡 OmniCast - Low-Latency Multi-Screen Casting WebApp
> **Complete Architecture, Parallel Dev Roadmap, & AI Vibe-Coding Context**

---

## 1. Executive Summary & Objective

**OmniCast** is a real-time, production-grade, zero-lag (<150ms latency) screen casting web application.
- **Presenter (Sender):** Any laptop, MacBook, desktop, or mobile device (via browser screen capture API).
- **Viewers (Receivers):** Up to 15+ screens (Smart TVs, iPads, Android tablets, other laptops, monitors) receiving the stream simultaneously in real-time.
- **Core Requirement:** Ultra-low latency (near-zero lag), high frame-rate (30-60 fps), crystal-clear text/video, and maximum cost efficiency (100% Free / $0 setup).

---

## 2. Why Traditional Approaches Fail & The Winning Architecture

### ❌ What NOT to do:
1. **HLS / RTMP / DASH:** Latency is 2–10 seconds. Unusable for live presentations or interactive screen sharing.
2. **WebSocket Base64 / JPEG Canvas Streaming:** Terrible compression, high CPU usage, battery drain, and lag accumulates over time.
3. **Pure WebRTC Mesh (P2P):** In a P2P mesh, 1 sender connects directly to 15 receivers. The sender's laptop must encode and upload the stream **15 separate times**. A mobile phone or laptop will instantly overheat, stutter, and drop frames.

### ✅ The Winning Solution: WebRTC + SFU (Selective Forwarding Unit)
- **SFU Architecture:** The sender laptop/phone encodes the screen **once** and sends a single WebRTC stream to an SFU server.
- The SFU server simply forwards the raw RTP video packets to all 15 connected viewers without re-encoding (zero transcoding overhead).
- **Latency:** ~50ms to 150ms (indistinguishable from a direct HDMI cable).
- **Presenter Bandwidth:** Only ~2.5 - 5 Mbps upload required regardless of whether 1 viewer or 50 viewers are watching.

---

## 3. Parallel Development Trees: Frontend vs Backend

To build frontend and backend simultaneously without blocking each other, we establish an **API Contract** first.

### 🤝 The API Contract (The Bridge between Frontend & Backend)
Both teams/prompts agree on this single endpoint:

**Endpoint:** `POST /api/token`
```json
// Request Body
{
  "roomName": "849201",
  "participantName": "viewer-screen-1",
  "role": "presenter" // or "viewer"
}

// Response Body
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "serverUrl": "wss://omnicast-xxxx.livekit.cloud"
}
```

---

### 🎨 Tree 1: FRONTEND WORKFLOW (Step-by-Step)

```
frontend/
├── app/
│   ├── layout.tsx                // Root layout, Fonts, ThemeProvider
│   ├── page.tsx                  // Home Landing UI
│   ├── present/
│   │   └── page.tsx              // Presenter Studio UI
│   └── watch/
│       └── [roomCode]/
│           └── page.tsx          // Viewer Fullscreen TV UI
├── components/
│   ├── ui/                       // Buttons, Inputs, Cards, Dialogs
│   ├── PinInput.tsx              // 4-Digit Auto-Focus OTP Box
│   ├── QrModal.tsx               // Large QR Code Modal for TV Pairing
│   ├── LiveViewersBadge.tsx      // Pulsing "14 Screens Live" Indicator
│   ├── StreamStatsHud.tsx        // FPS, Bitrate, Latency HUD
│   └── TvOverlay.tsx             // Smart TV "Tap to Watch" Fullscreen Glass
├── hooks/
│   ├── useScreenCapture.ts       // getDisplayMedia wrapper with FPS presets
│   ├── useLiveKitRoom.ts         // Connects to SFU & handles video tracks
│   └── useWakeLock.ts            // Keeps TV/Phone display awake
└── styles/
    └── globals.css               // Tailwind CSS & Glow animations
```

#### Frontend Execution Steps (Can be built with mock tokens!):
1. **F-Step 1 (Design System & Theme):** Setup Tailwind CSS, dark zinc background (`#09090b`), custom glowing neon borders, and Lucide React icons.
2. **F-Step 2 (Home Page UI):** Build the landing page with 2 cards:
   - Card A: "Cast Your Screen" CTA button.
   - Card B: 6-digit PIN input with auto-jumping focus + "Join Screen" button.
3. **F-Step 3 (Presenter Studio UI):** Build `/present`:
   - Top Header: Room PIN display, QR Code popup button, Live Viewer counter badge.
   - Center View: Video preview showing local screen capture mirror.
   - Bottom Controls: Quality toggle (1080p@30fps Slides vs 60fps Motion), System Audio toggle, and Red "Stop Cast" button.
4. **F-Step 4 (Viewer Theater UI):** Build `/watch/[roomCode]`:
   - Edge-to-edge `<video>` container (`playsinline`, `autoplay`, hardware accelerated).
   - Smart TV "Tap to Enter Fullscreen & Unmute" glassmorphism backdrop.
   - Auto-hiding HUD (controls fade out after 3 seconds of inactivity).
5. **F-Step 5 (Custom Hooks):**
   - `useWakeLock`: Calls `navigator.wakeLock.request('screen')` so screens never sleep.
   - `useScreenCapture`: Wraps `navigator.mediaDevices.getDisplayMedia`.

---

### ⚙️ Tree 2: BACKEND WORKFLOW (Step-by-Step)

```
backend/
├── app/api/
│   └── token/
│       └── route.ts              // LiveKit JWT Token Issuer
├── lib/
│   ├── livekit.ts                // LiveKit Server SDK instance & keys
│   └── roomManager.ts            // 6-digit random code generator & validator
└── .env.local                    // Secure API secrets
```

#### Backend Execution Steps (Can be tested via Postman / curl!):
1. **B-Step 1 (LiveKit Credentials):** Create free LiveKit Cloud account, generate `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_URL`.
2. **B-Step 2 (Room Manager Utility):** Implement secure 6-digit PIN generation (e.g. `Math.floor(100000 + Math.random() * 900000)`).
3. **B-Step 3 (Token API Implementation):** Create `app/api/token/route.ts` using `livekit-server-sdk`:
   - If `role === 'presenter'`: Grant permissions `canPublish: true`, `canSubscribe: true`, `roomAdmin: true`.
   - If `role === 'viewer'`: Grant permissions `canPublish: false`, `canSubscribe: true`.
   - Sign JWT with 6-hour expiration and return `{ token, serverUrl }`.
4. **B-Step 4 (Validation & Error Handling):** Add rate limiting / sanity checks for room codes and sanitize inputs.

---

### 🔌 How Parallel Development Plugs Together

1. **Frontend Mocking:** While backend is being set up, Frontend can use a mock token or test with hardcoded credentials to finalize 100% of the UI, animations, and TV testing.
2. **Backend Isolation:** Backend engineer tests `POST /api/token` using simple `curl` commands to confirm JWT tokens are valid and permissions match.
3. **The Merge (1 Line of Code):** Frontend replaces the mock fetch with `fetch('/api/token', ...)` -> Whole app is instantly production-ready!

---

## 4. Ready-to-Use Vibe-Coding Prompts

### Prompt for FRONTEND Only:
```markdown
You are an expert Frontend & UI/UX Engineer.
Build the complete Frontend for "OmniCast" using Next.js 14 (App Router), TypeScript, Tailwind CSS, and Lucide React.
Reference PROJECT_CONTEXT.md Section 3 (Tree 1: Frontend Workflow).
Create:
1. Home Landing UI (Hero, Cast Card, 4-digit PIN Join Card).
2. Presenter Studio UI (/present) with screen preview, QR modal, viewers badge, and controls.
3. Viewer Theater UI (/watch/[roomCode]) with edge-to-edge video, Smart TV "Tap to Watch" overlay, auto-hiding HUD, and Screen Wake Lock.
Mock the /api/token response for now so the UI is 100% functional visually.
```

### Prompt for BACKEND Only:
```markdown
You are an expert Backend & WebRTC Engineer.
Build the Backend Token API for "OmniCast" using Next.js 14 Route Handlers and `livekit-server-sdk`.
Reference PROJECT_CONTEXT.md Section 3 (Tree 2: Backend Workflow).
Create:
1. `app/api/token/route.ts`: Validate roomName, role (presenter/viewer), and issue signed LiveKit JWT tokens with appropriate publish/subscribe permissions.
2. Handle environment variables (LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_URL) securely.
```
