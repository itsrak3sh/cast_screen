# 🤝 OmniCast Contract: Person A (Frontend) & Person B (Backend)

> **Agreement between Frontend Engineer (Person A) and Backend Engineer (Person B)**

---

## 1. Roles & Addresses

| Developer | Responsibility | Local Address |
| :--- | :--- | :--- |
| **Person A (Frontend)** | UI, Buttons, Video Player, Screen Mirror, QR Code | `http://localhost:3000` |
| **Person B (Backend)** | Security, LiveKit Token Engine, Permissions | `http://localhost:4000` |

---

## 2. The Endpoint Contract

* **Path:** `/api/token`
* **Method:** `POST`
* **Local URL:** `http://localhost:4000/api/token`
* **Production URL (Vercel):** `https://omnicast.vercel.app/api/token`
* **Headers:** `Content-Type: application/json`

---

## 3. Request (Person A sends to Person B)

When a user clicks "Start Presentation" or enters a PIN on a TV screen, Person A sends:

```json
{
  "roomName": "8492",
  "participantName": "Presenter",
  "role": "presenter"
}
```

### Fields:
- `roomName` (string, required): 4-digit room PIN (e.g. "8492").
- `participantName` (string, required): Name of the user (e.g. "Presenter", "Viewer-1").
- `role` (string, required): Either `"presenter"` (allowed to broadcast screen) or `"viewer"` (only allowed to watch).

---

## 4. Response (Person B returns to Person A)

When Person B receives the request and generates the LiveKit token, Person B returns:

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "serverUrl": "wss://omnicast-demo.livekit.cloud"
}
```

### Fields:
- `token` (string): Signed LiveKit JWT access token with room permissions.
- `serverUrl` (string): LiveKit cloud SFU WebSocket URL.

---

## 5. Security (CORS)

Kyunki Person A `Port 3000` par hai aur Person B `Port 4000` par hai, Person B ka server CORS allow karega:
- `Access-Control-Allow-Origin: http://localhost:3000`
- `Access-Control-Allow-Methods: POST, OPTIONS`
