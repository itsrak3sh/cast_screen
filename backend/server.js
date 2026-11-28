const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const { AccessToken } = require('livekit-server-sdk');

const app = express();
const PORT = 4000;

// Security (CORS): Allows Person A (Port 3000) to talk to Person B (Port 4000)
app.use(cors({
  origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type']
}));

app.use(express.json());

// Health Check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', server: 'Person B Backend', port: PORT });
});

// The CONTRACT Endpoint agreed in CONTRACT.md
app.post('/api/token', async (req, res) => {
  try {
    const { roomName, participantName, role } = req.body;

    console.log(`[BACKEND] 📩 Request: ${participantName} (${role}) joining room ${roomName}`);

    if (!roomName || !participantName || !role) {
      return res.status(400).json({ error: 'Missing: roomName, participantName, or role' });
    }

    const apiKey = process.env.LIVEKIT_API_KEY || 'devkey';
    const apiSecret = process.env.LIVEKIT_API_SECRET || 'secret_dev_key_for_local_testing_12345';
    const serverUrl = process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL || 'wss://omnicast-demo.livekit.cloud';

    // Create Access Token
    const at = new AccessToken(apiKey, apiSecret, {
      identity: participantName,
      ttl: '6h',
    });

    const isPresenter = role === 'presenter';

    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: isPresenter,
      canPublishData: true,
      canSubscribe: true,
    });

    const token = await at.toJwt();
    console.log(`[BACKEND] ✅ Token generated for ${participantName}`);

    res.json({ token, serverUrl });
  } catch (error) {
    console.error('[BACKEND] ❌ Error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`===============================================`);
  console.log(`🚀 [PERSON B BACKEND LIVE]`);
  console.log(`📍 Listening on: http://localhost:${PORT}`);
  console.log(`🛡️ CORS enabled for: http://localhost:3000`);
  console.log(`===============================================`);
});
