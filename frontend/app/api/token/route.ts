import { NextRequest, NextResponse } from 'next/server';
import { AccessToken } from 'livekit-server-sdk';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { roomName, participantName, role } = body;

    if (!roomName || !participantName || !role) {
      return NextResponse.json(
        { error: 'Missing roomName, participantName, or role' },
        { status: 400 }
      );
    }

    const apiKey = process.env.LIVEKIT_API_KEY || 'devkey';
    const apiSecret = process.env.LIVEKIT_API_SECRET || 'secret_dev_key_for_local_testing_12345';
    const serverUrl =
      process.env.LIVEKIT_URL ||
      process.env.NEXT_PUBLIC_LIVEKIT_URL ||
      'wss://omnicast-demo.livekit.cloud';

    // Generate LiveKit Access Token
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
      canSubscribe: !isPresenter, // Presenter only broadcasts, never subscribes (saves CPU & bandwidth!)
    });

    const token = await at.toJwt();

    return NextResponse.json({
      token,
      serverUrl,
    });
  } catch (error: any) {
    console.error('[API /api/token] Error generating token:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate token' },
      { status: 500 }
    );
  }
}
