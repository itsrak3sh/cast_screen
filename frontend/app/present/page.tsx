'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Room, RoomEvent, LocalVideoTrack, LocalAudioTrack, Track, LocalTrackPublication, VideoPreset } from 'livekit-client';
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
  Camera,
  Smartphone,
  Sliders,
  ChevronDown,
  Zap,
  Sparkles
} from 'lucide-react';

type StreamQuality = '1080p' | '720p' | '1080p-60';

const QUALITY_PRESETS: Record<
  StreamQuality,
  { label: string; badge: string; width: number; height: number; maxBitrate: number; maxFps: number; description: string }
> = {
  '720p': {
    label: '720p Smart TV Fast (Zero Lag ⚡ Recommended)',
    badge: '720p Zero Lag',
    width: 1280,
    height: 720,
    maxBitrate: 1_200_000,
    maxFps: 24,
    description: 'Instant response on Haier/Smart TV & weak Wi-Fi (Eliminates delay completely)',
  },
  '1080p': {
    label: '1080p Full HD (Crisp Text & Code)',
    badge: '1080p 30FPS',
    width: 1920,
    height: 1080,
    maxBitrate: 2_200_000,
    maxFps: 30,
    description: 'Razor-sharp text for monitors, laptops & iPads',
  },
  '1080p-60': {
    label: '1080p High Motion (60 FPS)',
    badge: '1080p 60FPS',
    width: 1920,
    height: 1080,
    maxBitrate: 3_800_000,
    maxFps: 60,
    description: 'Ultra 60FPS for high-speed fiber internet',
  },
};

function PresenterStudioContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const roomCode = searchParams.get('room') || '1234';

  const [isCasting, setIsCasting] = useState(false);
  const [castSource, setCastSource] = useState<'screen' | 'camera'>('screen');
  const [streamQuality, setStreamQuality] = useState<StreamQuality>('720p');
  const [isQualityDropdownOpen, setIsQualityDropdownOpen] = useState(false);
  const [isLiveQualityMenuOpen, setIsLiveQualityMenuOpen] = useState(false);
  const [showScreenMirrorPreview, setShowScreenMirrorPreview] = useState(false);

  const [viewerCount, setViewerCount] = useState(0);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasTabAudio, setHasTabAudio] = useState(false);
  const [isTabSoundMuted, setIsTabSoundMuted] = useState(false);
  const [isMicOn, setIsMicOn] = useState(true); // 🎯 Default to TRUE: guarantees voice & ambient audio reaches TV!
  const [statusMessage, setStatusMessage] = useState('Ready to broadcast');
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const tabAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micPublicationRef = useRef<LocalTrackPublication | null>(null);
  const localVideoTrackRef = useRef<LocalVideoTrack | null>(null);
  const localVideoPublicationRef = useRef<LocalTrackPublication | null>(null);
  const roomRef = useRef<Room | null>(null);
  const audioMixerContextRef = useRef<AudioContext | null>(null);
  const mixerDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const tabGainNodeRef = useRef<GainNode | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const masterAudioPubRef = useRef<LocalTrackPublication | null>(null);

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

  // 🔊 Dynamic Tab/Computer Sound Mute/Unmute Toggle
  const toggleTabSound = () => {
    const nextMuted = !isTabSoundMuted;
    setIsTabSoundMuted(nextMuted);
    if (tabGainNodeRef.current) {
      tabGainNodeRef.current.gain.value = nextMuted ? 0.0 : 1.0;
    }
    if (tabAudioTrackRef.current) {
      if (nextMuted) tabAudioTrackRef.current.mute();
      else tabAudioTrackRef.current.unmute();
    }
  };

  // 🎙️ Dynamic Microphone Toggle (works before AND during broadcast)
  const toggleMicrophone = async () => {
    if (isMicOn) {
      if (micGainNodeRef.current) {
        micGainNodeRef.current.gain.value = 0.0;
      }
      if (micPublicationRef.current && roomRef.current && !masterAudioPubRef.current) {
        try {
          await roomRef.current.localParticipant.unpublishTrack(micPublicationRef.current.track as any);
        } catch (e) {
          console.warn('Error unpublishing mic:', e);
        }
        micPublicationRef.current = null;
      }
      setIsMicOn(false);
    } else {
      if (micGainNodeRef.current) {
        micGainNodeRef.current.gain.value = 1.0;
      } else if (!micStreamRef.current) {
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

          if (audioMixerContextRef.current && mixerDestinationRef.current && micTrack) {
            const micSource = audioMixerContextRef.current.createMediaStreamSource(new MediaStream([micTrack]));
            const micGain = audioMixerContextRef.current.createGain();
            micGain.gain.value = 1.0;
            micSource.connect(micGain);
            micGain.connect(mixerDestinationRef.current);
            micGainNodeRef.current = micGain;
          } else if (isCasting && roomRef.current && roomRef.current.state === 'connected' && micTrack) {
            const pub = await roomRef.current.localParticipant.publishTrack(micTrack, {
              name: 'mic-audio',
              source: Track.Source.Microphone,
            });
            micPublicationRef.current = pub;
          }
        } catch (micErr) {
          console.error('Microphone permission failed:', micErr);
          alert('Microphone permission denied. Please allow mic access in browser settings.');
        }
      }
      setIsMicOn(true);
      setAudioNotice(null);
    }
  };

  // 🚀 Start Screen Share (Optimized for ultra-low latency & sharp text)
  const startScreenCast = async () => {
    try {
      setStatusMessage('Requesting screen permissions...');
      setAudioNotice(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        alert(
          'Aapke phone ke is browser me screen recording API available nahi hai. Kripya Android Chrome ya Firefox me try karein, ya neeche Camera Share use karein!'
        );
        setStatusMessage('Browser screen capture not supported');
        return;
      }

      const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const preset = QUALITY_PRESETS[streamQuality];
      let stream: MediaStream;

      if (isMobile) {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
        });
      } else {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              frameRate: { ideal: 30, max: preset.maxFps },
              width: { ideal: preset.width },
              height: { ideal: preset.height },
            },
            audio: true,
          });
        } catch (captureErr) {
          console.warn('Desktop displayMedia with audio failed, retrying video only:', captureErr);
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              frameRate: { ideal: 30, max: preset.maxFps },
              width: { ideal: preset.width },
              height: { ideal: preset.height },
            },
          });
        }
      }

      // 🎙️ If isMicOn is true, acquire microphone audio so TV always receives real-time sound!
      if (isMicOn && !micStreamRef.current) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          micStreamRef.current = micStream;
        } catch (micErr) {
          console.warn('Microphone permission not granted or dismissed:', micErr);
          setIsMicOn(false);
        }
      }

      setCastSource('screen');
      await initializeBroadcast(stream);
    } catch (err: unknown) {
      console.error('Error starting screen cast:', err);
      const msg = err instanceof Error ? err.message : 'Screen share permission canceled';
      setStatusMessage(msg);
      setIsCasting(false);
    }
  };

  // 📷 Start Camera Broadcast
  const startCameraCast = async () => {
    try {
      setStatusMessage('Accessing phone camera...');
      setAudioNotice(null);

      const preset = QUALITY_PRESETS[streamQuality];
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: 30, max: 60 },
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      setCastSource('camera');
      setIsMicOn(true);
      await initializeBroadcast(stream);
    } catch (err: unknown) {
      console.error('Camera permission failed:', err);
      const msg = err instanceof Error ? err.message : 'Camera permission canceled';
      setStatusMessage(msg);
      setIsCasting(false);
    }
  };

  // ⚡ Universal Ultra-Low Latency LiveKit Broadcast Pipeline
  const initializeBroadcast = async (stream: MediaStream) => {
    streamRef.current = stream;

    const videoTrack = stream.getVideoTracks()[0];
    const audioTracks = stream.getAudioTracks();
    const tabAudioTrack = audioTracks.length > 0 ? audioTracks[0] : null;
    setHasTabAudio(!!tabAudioTrack);
    setIsTabSoundMuted(false);

    // 🎯 CRITICAL: contentHint = 'detail' tells WebRTC to NEVER blur text when scrolling!
    if ('contentHint' in videoTrack) {
      (videoTrack as any).contentHint = 'detail';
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
        dynacast: false, // OFF: Never pauses or throttles full 1080p stream!
      });
      roomRef.current = room;

      room.on(RoomEvent.ParticipantConnected, () => {
        setViewerCount(room.remoteParticipants.size);
      });
      room.on(RoomEvent.ParticipantDisconnected, () => {
        setViewerCount(room.remoteParticipants.size);
      });

      await room.connect(tokenData.serverUrl, tokenData.token, { autoSubscribe: false });

      const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const preset = QUALITY_PRESETS[streamQuality];

      // 🚀 Publish Pristine 1080p Stream (VP8: Universal Smart TV + Mobile + Laptop hardware decoding!)
      const localVideo = new LocalVideoTrack(videoTrack);
      localVideoTrackRef.current = localVideo;

      const videoPub = await room.localParticipant.publishTrack(localVideo, {
        videoCodec: 'vp8', // 🎯 CRITICAL: VP8 has universal hardware decoding on Haier TV & Android TV!
        simulcast: false, // Single stream: 100% bitrate goes to razor-sharp full resolution!
        degradationPreference: 'maintain-resolution', // 🎯 CRITICAL: NEVER downscales, text is always 100% sharp!
        videoEncoding: {
          maxBitrate: isMobile ? 3_000_000 : preset.maxBitrate,
          maxFramerate: preset.maxFps,
        },
      });
      localVideoPublicationRef.current = videoPub;

      // 🎛️ Unified Audio Mixer: Blends Video/Tab Sound + Teacher Voice into 1 Master Stream!
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioMixerContextRef.current = ctx;
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }

          const dest = ctx.createMediaStreamDestination();
          mixerDestinationRef.current = dest;
          let hasAudioSource = false;

          // 1. Connect Tab / Video Audio (100% volume for YouTube / video playback)
          if (tabAudioTrack) {
            const tabSource = ctx.createMediaStreamSource(new MediaStream([tabAudioTrack]));
            const tabGain = ctx.createGain();
            tabGain.gain.value = isTabSoundMuted ? 0.0 : 1.0;
            tabSource.connect(tabGain);
            tabGain.connect(dest);
            tabGainNodeRef.current = tabGain;
            hasAudioSource = true;
          }

          // 2. Connect Microphone (Teacher Voice)
          if (isMicOn && micStreamRef.current) {
            const micTrack = micStreamRef.current.getAudioTracks()[0];
            if (micTrack) {
              const micSource = ctx.createMediaStreamSource(new MediaStream([micTrack]));
              const micGain = ctx.createGain();
              micGain.gain.value = 1.0;
              micSource.connect(micGain);
              micGain.connect(dest);
              micGainNodeRef.current = micGain;
              hasAudioSource = true;
            }
          }

          if (hasAudioSource) {
            const masterTrack = dest.stream.getAudioTracks()[0];
            if (masterTrack) {
              const localAudio = new LocalAudioTrack(masterTrack);
              const pub = await room.localParticipant.publishTrack(localAudio, {
                name: 'master-audio',
                source: Track.Source.Microphone,
                dtx: false,
              });
              masterAudioPubRef.current = pub;
            }
          }
        }
      } catch (mixErr) {
        console.warn('Audio mixer setup error, falling back:', mixErr);
        if (tabAudioTrack) {
          const localAudio = new LocalAudioTrack(tabAudioTrack);
          tabAudioTrackRef.current = localAudio;
          await room.localParticipant.publishTrack(localAudio, {
            name: 'screen-audio',
            source: Track.Source.ScreenShareAudio,
          });
        }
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
      }

      if (!tabAudioTrack) {
        setAudioNotice(
          "Mac Tips: YouTube ya kisi bhi video ki internal aawaz TV par bhejne ke liye Screen Share popup me 'Chrome Tab' chunein aur 'Also share tab audio' check karein. Entire Screen me Mac system sound allow nahi karta."
        );
      } else {
        setAudioNotice(null);
      }

      setStatusMessage(`● Broadcasting Live (${preset.badge} • Zero Lag)`);
    } else {
      setStatusMessage('Preview active (Mock Mode)');
    }
  };

  // ⚡ Change Stream Quality Live During Active Broadcast!
  const changeLiveStreamQuality = async (q: StreamQuality) => {
    setStreamQuality(q);
    setIsLiveQualityMenuOpen(false);
    const preset = QUALITY_PRESETS[q];

    if (localVideoPublicationRef.current?.track) {
      const localTrack = localVideoPublicationRef.current.track as LocalVideoTrack;

      // 1. Dynamically apply resolution and framerate to media track
      try {
        await localTrack.mediaStreamTrack.applyConstraints({
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: preset.maxFps, max: preset.maxFps },
        });
      } catch (err) {
        console.warn('applyConstraints notice:', err);
      }

      // 2. Dynamically update RTCRtpSender encoding parameters
      if (localTrack.sender) {
        try {
          const params = localTrack.sender.getParameters();
          if (params.encodings && params.encodings.length > 0) {
            params.encodings[0].maxBitrate = preset.maxBitrate;
            params.encodings[0].maxFramerate = preset.maxFps;
            await localTrack.sender.setParameters(params);
          }
        } catch (err) {
          console.warn('Failed to update RTCRtpSender parameters:', err);
        }
      }
    }

    setStatusMessage(`● Broadcasting Live (${preset.badge})`);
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
    if (audioMixerContextRef.current) {
      audioMixerContextRef.current.close().catch(() => {});
      audioMixerContextRef.current = null;
    }
    mixerDestinationRef.current = null;
    tabGainNodeRef.current = null;
    micGainNodeRef.current = null;
    masterAudioPubRef.current = null;
    tabAudioTrackRef.current = null;
    micPublicationRef.current = null;
    localVideoTrackRef.current = null;
    localVideoPublicationRef.current = null;
    setIsLiveQualityMenuOpen(false);
    if (roomRef.current) {
      roomRef.current.disconnect();
      roomRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCasting(false);
    setHasTabAudio(false);
    setIsTabSoundMuted(false);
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
            {castSource === 'camera' ? <Camera className="w-5 h-5" /> : <ScreenShare className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="font-bold text-white text-sm">OmniCast Studio</h1>
            <p className="text-xs text-zinc-400">{statusMessage}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {hasTabAudio && (
            <span
              className={`hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${
                !isTabSoundMuted
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-400'
              }`}
            >
              {!isTabSoundMuted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{!isTabSoundMuted ? 'Tab Sound Live' : 'Tab Sound Muted'}</span>
            </span>
          )}

          {isMicOn && (
            <span className="hidden sm:flex items-center gap-1 px-2.5 py-1 bg-indigo-500/10 border border-indigo-500/20 rounded-full text-indigo-300 text-xs font-medium">
              <Mic className="w-3.5 h-3.5 text-indigo-400" />
              <span>Mic Live</span>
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
            <span className="hidden sm:inline">Show QR</span>
          </button>
        </div>
      </header>

      {/* Audio Guidance Banner */}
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
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="relative w-full max-w-4xl aspect-[9/16] sm:aspect-video rounded-3xl bg-zinc-900 border border-zinc-800 overflow-hidden shadow-2xl flex items-center justify-center">
          {/* Active Screen Cast Studio View (Prevents recursive GPU mirror loops & heating!) */}
          {isCasting && castSource === 'screen' ? (
            <div className="flex flex-col items-center justify-center text-center p-8 max-w-lg z-10">
              <div className="relative mb-6">
                <div className="w-20 h-20 rounded-3xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shadow-xl">
                  <ScreenShare className="w-10 h-10 text-indigo-400 animate-pulse" />
                </div>
                <span className="absolute -top-1 -right-1 flex h-4 w-4">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500"></span>
                </span>
              </div>

              <h2 className="text-2xl font-bold text-white mb-1.5">You are Broadcasting Live</h2>
              <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
                Streaming screen in <span className="text-emerald-400 font-semibold">{QUALITY_PRESETS[streamQuality].badge}</span> to <span className="text-white font-semibold">{viewerCount} screens</span>.
              </p>

              {/* Connected TV Quick Info */}
              <div className="bg-zinc-800/80 border border-zinc-700/60 rounded-2xl p-4 w-full flex items-center justify-around mb-6 text-center">
                <div>
                  <div className="text-[11px] text-zinc-400 uppercase font-semibold">Room PIN</div>
                  <div className="text-xl font-mono font-extrabold text-indigo-400 tracking-wider">{roomCode}</div>
                </div>
                <div className="h-8 w-px bg-zinc-700" />
                <div>
                  <div className="text-[11px] text-zinc-400 uppercase font-semibold">Smart TV URL</div>
                  <div className="text-sm font-mono font-bold text-white">is.gd/tvcast</div>
                </div>
              </div>

              {/* Optional Mirror Preview Toggle */}
              <button
                type="button"
                onClick={() => setShowScreenMirrorPreview(!showScreenMirrorPreview)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-white bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700 transition-all cursor-pointer"
              >
                <span>{showScreenMirrorPreview ? '🙈 Hide Mirror Preview' : '👁️ Show Mirror Preview'}</span>
              </button>

              {showScreenMirrorPreview && (
                <div className="mt-4 w-full rounded-2xl overflow-hidden border border-zinc-700 shadow-xl">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full aspect-video object-contain bg-black"
                  />
                </div>
              )}
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-contain ${!isCasting ? 'hidden' : 'block'}`}
            />
          )}

          {!isCasting && (
            <div className="text-center p-6 max-w-md">
              <div className="w-16 h-16 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mx-auto mb-6">
                <Smartphone className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold text-white mb-2">Ready to Broadcast</h2>
              <p className="text-sm text-zinc-400 mb-6">
                Cast your screen or camera to 15+ devices in real-time with ultra-low latency.
              </p>

              {/* 🎛️ Presenter Quality Selector Dropdown */}
              <div className="mb-6 relative">
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <span className="text-xs text-zinc-400 font-medium flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                    Stream Quality Mode
                  </span>
                  <span className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
                    <Zap className="w-3 h-3" />
                    Ultra-Low Latency
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setIsQualityDropdownOpen(!isQualityDropdownOpen)}
                  className="w-full flex items-center justify-between px-4 py-3 bg-zinc-850 hover:bg-zinc-800 border border-zinc-700/80 rounded-2xl text-left transition-all cursor-pointer shadow-md"
                >
                  <div>
                    <div className="text-sm font-semibold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span>{QUALITY_PRESETS[streamQuality].label}</span>
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">{QUALITY_PRESETS[streamQuality].description}</div>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform ${isQualityDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {isQualityDropdownOpen && (
                  <div className="absolute top-full left-0 right-0 mt-2 bg-zinc-900 border border-zinc-700 rounded-2xl p-1.5 shadow-2xl z-50 flex flex-col gap-1">
                    {(Object.keys(QUALITY_PRESETS) as StreamQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setStreamQuality(q);
                          setIsQualityDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left cursor-pointer transition-all ${
                          streamQuality === q
                            ? 'bg-indigo-600/20 text-indigo-300 font-medium border border-indigo-500/30'
                            : 'hover:bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{QUALITY_PRESETS[q].label}</div>
                          <div className="text-[11px] text-zinc-400">{QUALITY_PRESETS[q].description}</div>
                        </div>
                        {streamQuality === q && <Check className="w-4 h-4 text-indigo-400" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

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
                  <span>{isMicOn ? '🎙️ Microphone Voice Enabled' : '🎙️ Click to Include Voice / Mic'}</span>
                </button>
              </div>

              {/* Broadcast Action Button */}
              <div className="flex flex-col gap-3">
                <button
                  onClick={startScreenCast}
                  className="w-full py-4 px-6 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-2xl transition-all shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 cursor-pointer text-base active:scale-95"
                >
                  <ScreenShare className="w-5 h-5" />
                  <span>🖥️ Start Screen Share ({QUALITY_PRESETS[streamQuality].badge})</span>
                </button>
              </div>
            </div>
          )}

          {/* Floating Controls Bar while Casting */}
          {isCasting && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 sm:gap-3 bg-zinc-900/95 backdrop-blur-md border border-zinc-700 px-4 sm:px-5 py-2.5 rounded-2xl shadow-2xl z-40">
              {/* Dynamic Live Quality Switcher */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsLiveQualityMenuOpen(!isLiveQualityMenuOpen)}
                  className="flex items-center gap-1.5 px-3 py-1 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-emerald-400 rounded-xl cursor-pointer transition-all active:scale-95"
                  title="Change Live Broadcast Quality"
                >
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{QUALITY_PRESETS[streamQuality].badge}</span>
                  <ChevronDown className={`w-3 h-3 text-zinc-400 transition-transform ${isLiveQualityMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isLiveQualityMenuOpen && (
                  <div className="absolute bottom-full left-0 mb-2 w-56 bg-zinc-900/95 backdrop-blur-xl border border-zinc-700 rounded-2xl p-1.5 shadow-2xl z-50 flex flex-col gap-1">
                    <div className="px-3 py-1.5 text-[11px] font-semibold text-zinc-400 border-b border-zinc-800">
                      Live Streaming Quality
                    </div>
                    {(Object.keys(QUALITY_PRESETS) as StreamQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => changeLiveStreamQuality(q)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left cursor-pointer transition-all ${
                          streamQuality === q
                            ? 'bg-indigo-600/25 text-indigo-300 font-medium border border-indigo-500/40'
                            : 'hover:bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{QUALITY_PRESETS[q].label}</div>
                          <div className="text-[10px] text-zinc-400">{QUALITY_PRESETS[q].description}</div>
                        </div>
                        {streamQuality === q && <Check className="w-4 h-4 text-emerald-400" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="h-4 w-px bg-zinc-700" />

              {/* 🔊 Computer / Tab Sound Toggle */}
              {hasTabAudio && (
                <button
                  onClick={toggleTabSound}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                    !isTabSoundMuted
                      ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                      : 'bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                  title={!isTabSoundMuted ? 'Mute Computer/Tab Sound' : 'Unmute Computer/Tab Sound'}
                >
                  {!isTabSoundMuted ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-zinc-400" />}
                  <span>{!isTabSoundMuted ? 'Sound ON' : 'Sound OFF'}</span>
                </button>
              )}

              {/* 🎙️ Microphone Toggle */}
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
                className="flex items-center gap-1.5 px-3.5 py-1 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-xl cursor-pointer shadow-md active:scale-95"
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
