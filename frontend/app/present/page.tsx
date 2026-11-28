'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Room, RoomEvent, LocalVideoTrack, LocalAudioTrack, Track, LocalTrackPublication } from 'livekit-client';
import { getCastToken } from '@/services/tokenService';
import { QrModal } from '@/components/QrModal';
import { LiveViewersBadge } from '@/components/LiveViewersBadge';
import {
  ScreenShare,
  StopCircle,
  QrCode,
  Copy,
  Check,
  RefreshCw,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  AlertTriangle,
  Info
} from 'lucide-react';

function PresenterStudioContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const roomCode = searchParams.get('room') || '1234';

  const [isCasting, setIsCasting] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasTabAudio, setHasTabAudio] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Ready to broadcast');
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micPublicationRef = useRef<LocalTrackPublication | null>(null);
  const roomRef = useRef<Room | null>(null);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const generateNewPin = () => {
    stopScreenCast();
    const newCode = Math.floor(1000 + Math.random() * 9000).toString();
    router.push(`/present?room=${newCode}`);
  };

  // 🎙️ Dynamic Microphone Toggle (works before AND during broadcast)
  const toggleMicrophone = async () => {
    if (isMicOn) {
      // Turn OFF mic
      if (micPublicationRef.current && roomRef.current) {
        try {
          await roomRef.current.localParticipant.unpublishTrack(micPublicationRef.current.track as any);
        } catch (e) {
          console.warn('Error unpublishing mic:', e);
        }
        micPublicationRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      setIsMicOn(false);
    } else {
      // Turn ON mic
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = micStream;
        const micTrack = micStream.getAudioTracks()[0];

        if (isCasting && roomRef.current && roomRef.current.state === 'connected') {
          const pub = await roomRef.current.localParticipant.publishTrack(micTrack, {
            name: 'mic-audio',
            source: Track.Source.Microphone,
          });
          micPublicationRef.current = pub;
        }

        setIsMicOn(true);
        setAudioNotice(null);
      } catch (micErr) {
        console.error('Microphone permission failed:', micErr);
        alert('Microphone permission denied. Please allow mic access in browser settings.');
      }
    }
  };

  const startScreenCast = async () => {
    try {
      setStatusMessage('Requesting screen & audio permissions...');
      setAudioNotice(null);

      // 🚀 Chromium screen & tab capture with audio flag
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 60, max: 60 },
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
        },
        audio: true, // Boolean true ensures widest browser compatibility
      });
      streamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];
      const audioTracks = stream.getAudioTracks();
      const tabAudioTrack = audioTracks.length > 0 ? audioTracks[0] : null;
      setHasTabAudio(!!tabAudioTrack);

      if (!tabAudioTrack && !isMicOn) {
        setAudioNotice(
          "macOS Notice: If you shared 'Entire Screen', macOS does not capture computer audio. To share audio: Share a 'Brave/Chrome Tab' (with 'Share audio' checked) or click 'Turn Mic ON' below."
        );
      }

      if ('contentHint' in videoTrack) {
        (videoTrack as any).contentHint = 'motion';
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      videoTrack.onended = () => {
        stopScreenCast();
      };

      setIsCasting(true);
      setStatusMessage('Connecting to LiveKit SFU Cloud...');

      const tokenData = await getCastToken(roomCode, 'Presenter', 'presenter');

      if (!tokenData.isMock && tokenData.token && tokenData.serverUrl) {
        const room = new Room({
          adaptiveStream: false,
          dynacast: false,
        });
        roomRef.current = room;

        room.on(RoomEvent.ParticipantConnected, () => {
          setViewerCount(room.remoteParticipants.size);
        });
        room.on(RoomEvent.ParticipantDisconnected, () => {
          setViewerCount(room.remoteParticipants.size);
        });

        await room.connect(tokenData.serverUrl, tokenData.token);

        // 🚀 Optimized Video Stream (5 Mbps target for low-latency stability across regions)
        const localVideo = new LocalVideoTrack(videoTrack);
        await room.localParticipant.publishTrack(localVideo, {
          videoCodec: 'h264',
          simulcast: false,
          videoEncoding: {
            maxBitrate: 5_000_000,
            maxFramerate: 60,
          },
          degradationPreference: 'maintain-resolution',
        });

        // 🔊 Publish Tab/System Audio if captured
        if (tabAudioTrack) {
          const localAudio = new LocalAudioTrack(tabAudioTrack);
          await room.localParticipant.publishTrack(localAudio, {
            name: 'screen-audio',
            source: Track.Source.ScreenShareAudio,
          });
        }

        // 🎙️ Publish Mic Audio if already turned on
        if (isMicOn && micStreamRef.current) {
          const micTrack = micStreamRef.current.getAudioTracks()[0];
          if (micTrack) {
            const pub = await room.localParticipant.publishTrack(micTrack, {
              name: 'mic-audio',
              source: Track.Source.Microphone,
            });
            micPublicationRef.current = pub;
          }
        }

        setStatusMessage('● Broadcasting Live (60 FPS Ultra-Low Latency)');
      } else {
        setStatusMessage('Preview active (Mock Mode)');
      }
    } catch (err: unknown) {
      console.error('Error starting screen cast:', err);
      const msg = err instanceof Error ? err.message : 'Screen share permission canceled';
      setStatusMessage(msg);
      setIsCasting(false);
    }
  };

  const stopScreenCast = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    micPublicationRef.current = null;
    if (roomRef.current) {
      roomRef.current.disconnect();
      roomRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCasting(false);
    setHasTabAudio(false);
    setIsMicOn(false);
    setAudioNotice(null);
    setViewerCount(0);
    setStatusMessage('Broadcast stopped');
  };

  useEffect(() => {
    return () => {
      stopScreenCast();
    };
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col text-zinc-100">
      {/* Header */}
      <header className="h-16 border-b border-zinc-800 bg-zinc-900/60 px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <ScreenShare className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-white text-sm">OmniCast Studio</h1>
            <p className="text-xs text-zinc-400">{statusMessage}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Audio Status Badges */}
          {hasTabAudio && (
            <span className="flex items-center gap-1 px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-xs font-medium">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Tab Sound Live</span>
            </span>
          )}

          {isMicOn && (
            <span className="flex items-center gap-1 px-2.5 py-1 bg-indigo-500/10 border border-indigo-500/20 rounded-full text-indigo-300 text-xs font-medium">
              <Mic className="w-3.5 h-3.5 text-indigo-400" />
              <span>Mic Voice Live</span>
            </span>
          )}

          {!hasTabAudio && !isMicOn && isCasting && (
            <span className="flex items-center gap-1 px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 rounded-full text-amber-400 text-xs">
              <VolumeX className="w-3.5 h-3.5" />
              <span>No Audio</span>
            </span>
          )}

          <LiveViewersBadge count={viewerCount} />

          {/* 4-Digit PIN */}
          <div className="flex items-center bg-zinc-800 border border-zinc-700 rounded-xl px-2.5 py-1 gap-2">
            <span className="text-xs text-zinc-400">PIN:</span>
            <span className="font-mono font-bold text-indigo-400">{roomCode}</span>
            <button onClick={handleCopyCode} title="Copy PIN" className="p-1 hover:text-white text-zinc-400 cursor-pointer">
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button onClick={generateNewPin} title="Generate New 4-digit PIN" className="p-1 hover:text-white text-zinc-400 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={() => setIsQrOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium border border-zinc-700 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-indigo-400" />
            <span>Show QR</span>
          </button>
        </div>
      </header>

      {/* Audio Guidance Banner if Entire Screen was selected on Mac */}
      {audioNotice && (
        <div className="bg-amber-950/60 border-b border-amber-500/30 px-6 py-2.5 flex items-center justify-between text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span>{audioNotice}</span>
          </div>
          <button
            onClick={toggleMicrophone}
            className="ml-4 px-3 py-1 bg-amber-500 hover:bg-amber-400 text-black font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Turn Mic ON Now</span>
          </button>
        </div>
      )}

      {/* Main Studio Viewport */}
      <main className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="relative w-full max-w-4xl aspect-video rounded-3xl bg-zinc-900 border border-zinc-800 overflow-hidden shadow-2xl flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-contain ${!isCasting ? 'hidden' : 'block'}`}
          />

          {!isCasting && (
            <div className="text-center p-6 max-w-md">
              <div className="w-16 h-16 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mx-auto mb-6">
                <ScreenShare className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold text-white mb-2">Ready to Broadcast</h2>
              <p className="text-sm text-zinc-400 mb-6">
                Broadcast your screen to 15+ devices in real-time with ultra-low latency.
              </p>

              {/* Mic Toggle Option */}
              <div className="flex flex-col items-center gap-2 mb-6">
                <button
                  type="button"
                  onClick={toggleMicrophone}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    isMicOn
                      ? 'bg-emerald-600/20 border border-emerald-500/50 text-emerald-300'
                      : 'bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white'
                  }`}
                >
                  {isMicOn ? <Mic className="w-4 h-4 text-emerald-400" /> : <MicOff className="w-4 h-4 text-zinc-400" />}
                  <span>{isMicOn ? '🎙️ Microphone Voice Enabled' : '🎙️ Click to Include Mic / Voice'}</span>
                </button>
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 text-center max-w-xs">
                  <Info className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />
                  <span>On Mac: To share YouTube sound, choose <b>&quot;Tab&quot;</b> when prompted, or enable Mic above.</span>
                </div>
              </div>

              <button
                onClick={startScreenCast}
                className="w-full py-3.5 px-6 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-2xl transition-all shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 cursor-pointer"
              >
                <ScreenShare className="w-5 h-5" />
                <span>Start Screen Share</span>
              </button>
            </div>
          )}

          {/* Floating Controls Bar while Casting */}
          {isCasting && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-zinc-900/95 backdrop-blur-md border border-zinc-700 px-5 py-2.5 rounded-2xl shadow-2xl">
              <span className="text-xs text-emerald-400 font-medium">● 60 FPS Live</span>

              <div className="h-4 w-px bg-zinc-700" />

              {/* Dynamic Mic Toggle While Broadcasting */}
              <button
                onClick={toggleMicrophone}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                  isMicOn
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white'
                }`}
                title={isMicOn ? 'Mute Microphone' : 'Turn Microphone ON'}
              >
                {isMicOn ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>{isMicOn ? 'Mic ON' : 'Turn Mic ON'}</span>
              </button>

              <button
                onClick={stopScreenCast}
                className="flex items-center gap-1.5 px-3.5 py-1 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-xl cursor-pointer shadow-md"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Stop Cast</span>
              </button>
            </div>
          )}
        </div>
      </main>

      <QrModal isOpen={isQrOpen} onClose={() => setIsQrOpen(false)} roomCode={roomCode} />
    </div>
  );
}

export default function PresenterStudio() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-400">Loading Studio...</div>}>
      <PresenterStudioContent />
    </Suspense>
  );
}
