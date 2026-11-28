/**
 * 🤝 PERSON A'S INDEPENDENT SERVICE (Mock vs Real Switch)
 * 
 * - USE_MOCK_API = true  --> Frontend runs with Mock Token (No Backend needed!)
 * - USE_MOCK_API = false --> Frontend connects to Person B on Port 4000
 */

export const USE_MOCK_API = false; // 👈 TRUE = RUNS INDEPENDENTLY!

export const BACKEND_URL = '/api/token';

export async function getCastToken(
  roomName: string,
  participantName: string,
  role: 'presenter' | 'viewer'
) {
  // 1. MOCK MODE (Person A tests UI completely alone)
  if (USE_MOCK_API) {
    console.log('🧪 [MOCK MODE] Person A is testing UI with a simulated token!');
    await new Promise((resolve) => setTimeout(resolve, 300));
    return {
      token: 'fake_mock_token_for_instant_ui_testing',
      serverUrl: 'wss://omnicast-demo.livekit.cloud',
      isMock: true,
    };
  }

  // 2. REAL HANDSHAKE (When Person B's backend is ready)
  console.log(`📡 [HANDSHAKE] Requesting real token from ${BACKEND_URL}...`);
  const response = await fetch(BACKEND_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomName, participantName, role }),
  });

  if (!response.ok) {
    throw new Error(`Backend returned status ${response.status}`);
  }

  return response.json();
}
