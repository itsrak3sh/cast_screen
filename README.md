# 📡 OmniCast - Ultra Low-Latency Multi-Screen Casting WebApp

OmniCast is a production-grade, low-cost screen casting web application built on WebRTC SFU (Selective Forwarding Unit) architecture. It allows broadcasting a high-resolution, 60 FPS screen stream with synchronized audio from 1 host device (Mac, Windows, Linux, Android) to **15+ viewer screens simultaneously** with ultra-low latency (<150-200ms).

---

## ✨ Features

- **⚡ Ultra-Low Latency (<150-200ms):** Powered by LiveKit WebRTC SFU instead of traditional HLS or mesh WebRTC.
- **🖥️ 60 FPS Smooth Streaming:** Optimized H.264 video encoding with dynamic bitrate adaptation.
- **🔊 Multi-Source Audio Sync:**
  - Direct digital browser tab audio capture.
  - Live 1-click microphone voice broadcast (works before and during broadcast).
  - Mobile audio policy handling with instant 1-tap unmute.
- **🔍 Fullscreen Pan & Zoom Theater:**
  - 2-finger pinch-to-zoom (1.0x to 5.0x).
  - 1-finger drag pan when zoomed in to inspect code or small details.
  - Quick double-tap zoom (1.0x ↔ 2.5x).
  - Dedicated on-screen zoom control pill (`-`, `+`, `Reset`).
  - Desktop mouse wheel zoom.
- **📱 4-Digit Room PIN & QR Code:** Join in seconds by entering a 4-digit code or scanning the QR code on any phone, tablet, or TV.
- **🔋 Mobile Battery & Screen Wake Lock:** Keeps viewer screens awake during presentations without dimming or sleeping.
- **💰 $0 Zero-Cost Architecture:** Ephemeral in-memory WebRTC state, no persistent cloud database required.

---

## 🏗️ Architecture

```
[ Presenter (Host) ]
   │
   ├── Capture: getDisplayMedia (60 FPS H.264) + getUserMedia (Mic Audio)
   └── Publish: 1 single upstream pipe (~4-5 Mbps)
         │
         ▼
[ WebRTC SFU (LiveKit Cloud / Self-Hosted) ]
   │
   ├── Packet routing (Selective Forwarding)
   └── Zero transcoding latency
         │
         ├──▶ [ Viewer 1 (iPhone / Android) ]
         ├──▶ [ Viewer 2 (MacBook / Laptop) ]
         ├──▶ [ Viewer 3 (Smart TV / Tablet) ]
         └──▶ [ ... 15+ Concurrent Viewers ]
```

---

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ installed
- Free LiveKit Cloud account (or self-hosted LiveKit server)

### 1. Clone & Setup
```bash
git clone https://github.com/itsrak3sh/cast_screen.git
cd cast_screen
```

### 2. Configure Backend
```bash
cd backend
npm install
cp .env.example .env
```
Edit `backend/.env` with your LiveKit credentials:
```env
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=your_api_key
LIVEKIT_API_SECRET=your_api_secret
```

Start the backend (Port 4000):
```bash
node server.js
```

### 3. Configure Frontend
In a new terminal:
```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) on your browser.

---

## 📂 Project Structure

```
cast_screen/
├── backend/
│   ├── server.js              # Express JWT Token Server for LiveKit SFU (Port 4000)
│   ├── package.json
│   └── .env.example
├── frontend/
│   ├── app/
│   │   ├── page.tsx           # Home Landing (PIN input & Cast Start)
│   │   ├── present/page.tsx   # Presenter Studio (Screen/Tab capture & Live Mic)
│   │   └── watch/[roomCode]/  # Viewer Theater (Pinch Zoom & Fullscreen Video)
│   ├── components/            # LiveViewersBadge, QrModal, TvOverlay
│   ├── services/              # tokenService.ts
│   └── hooks/                 # useWakeLock.ts
├── CONTRACT.md                # Frontend/Backend API Contract
├── PROJECT_CONTEXT.md         # Full Architecture, PRD, and Context
└── README.md
```

---

## 📄 License
MIT License.
