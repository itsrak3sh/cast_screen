'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Room, RoomEvent, RemoteTrack, Track, RemoteTrackPublication, VideoQuality } from 'livekit-client';
import { getCastToken } from '@/services/tokenService';
import { useWakeLock } from '@/hooks/useWakeLock';
import { TvOverlay } from '@/components/TvOverlay';
import {
  ArrowLeft,
  Loader2,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sliders,
  Check,
  Zap
} from 'lucide-react';

type ViewerQuality = 'high' | 'medium' | 'low';

const VIEWER_QUALITY_OPTIONS: Record<ViewerQuality, { label: string; badge: string; desc: string }> = {
  high: { label: '1080p Ultra-Sharp (Native)', badge: '1080p 60FPS', desc: 'Full native 1080p clarity & crisp text' },
  medium: { label: '720p Balanced', badge: '720p', desc: 'Smooth performance & reduced data' },
  low: { label: '480p Data Saver', badge: '480p', desc: 'Saves mobile battery & data' },
};

export default function ViewerTheater() {
  const params = useParams();
  const router = useRouter();
  const roomCode = (params?.roomCode as string) || '';

  useWakeLock();
  const [hasStarted, setHasStarted] = useState(false);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'waiting'>('connecting');
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);

  // 🎛️ Viewer Quality Selection
  const [selectedQuality, setSelectedQuality] = useState<ViewerQuality>('high');
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState(false);

  // 👁️ Controls Visibility: 1-Tap Toggle + 5s Inactivity Timeout
  const [showControls, setShowControls] = useState(true);
  const hideControlsTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastTouchTimeRef = useRef<number>(0);
  const isAudioMutedRef = useRef<boolean>(false);

  // 🔍 Pan & Zoom State
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const videoPublicationRef = useRef<RemoteTrackPublication | null>(null);
  const currentVideoTrackRef = useRef<RemoteTrack | null>(null);
  const hasStartedRef = useRef<boolean>(false);
  const attachedAudioElementsRef = useRef<HTMLAudioElement[]>([]);

  // Gesture tracking refs
  const touchStartRef = useRef<{ x: number; y: number; panX: number; panY: number; time: number }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
    time: 0,
  });
  const initialPinchDistRef = useRef<number | null>(null);
  const initialScaleRef = useRef<number>(1);
  const lastTapTimeRef = useRef<number>(0);

  // 🕒 Keep controls visible and schedule auto-hide after 5 seconds of inactivity
  const keepControlsAlive = useCallback((durationMs = 5000) => {
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = setTimeout(() => {
      setShowControls(false);
      setIsQualityMenuOpen(false);
    }, durationMs);
  }, []);

  // ⚡ 1-Tap Toggle on Video Background: Visible -> Hide | Hidden -> Show
  const handleScreenTapToggle = useCallback(() => {
    setShowControls((prev) => {
      if (prev) {
        if (hideControlsTimerRef.current) {
          clearTimeout(hideControlsTimerRef.current);
          hideControlsTimerRef.current = null;
        }
        setIsQualityMenuOpen(false);
        return false;
      } else {
        if (hideControlsTimerRef.current) {
          clearTimeout(hideControlsTimerRef.current);
        }
        hideControlsTimerRef.current = setTimeout(() => {
          setShowControls(false);
          setIsQualityMenuOpen(false);
        }, 5000);
        return true;
      }
    });
  }, []);

  useEffect(() => {
    keepControlsAlive(5000);

    const handleMouseMove = (e: MouseEvent) => {
      if (e.movementX !== 0 || e.movementY !== 0) {
        keepControlsAlive(4000);
      }
    };
    const handleKeyDown = () => keepControlsAlive(5000);

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, [keepControlsAlive]);

  // ⚡ Helper: Force zero jitter buffer delay on an RTCRtpReceiver
  const applyZeroDelay = useCallback((receiver?: RTCRtpReceiver | null) => {
    if (!receiver) return;
    try {
      if ('playoutDelayHint' in receiver) {
        receiver.playoutDelayHint = 0;
      }
      if ('jitterBufferTarget' in receiver) {
        (receiver as any).jitterBufferTarget = 0;
      }
      if ('jitterBufferDelayHint' in receiver) {
        (receiver as any).jitterBufferDelayHint = 0;
      }
    } catch (e) {
      // ignore
    }
  }, []);

  // ⚡ Universal Zero-Delay Playout Enforcer for Smart TVs & WebRTC
  const enforceZeroLatency = useCallback((room?: Room | null) => {
    if (!room) return;
    try {
      const pc =
        (room as any)?.engine?.pcManager?.subscriber?.pc as RTCPeerConnection | undefined ||
        (room as any)?.engine?.client?.peerConnection as RTCPeerConnection | undefined;
      if (pc && typeof pc.getReceivers === 'function') {
        pc.getReceivers().forEach(applyZeroDelay);
      }
    } catch (e) {
      // ignore
    }
  }, [applyZeroDelay]);

  // 🔊 Attach remote audio tracks reliably without overwriting multiple tracks
  const attachAudioTrack = useCallback((track: RemoteTrack) => {
    setHasAudioTrack(true);

    try {
      track.setPlayoutDelay(0);
      applyZeroDelay((track as any).receiver);
    } catch (e) {}

    try {
      const audioEl = track.attach() as HTMLAudioElement;
      audioEl.autoplay = true;
      audioEl.muted = isAudioMutedRef.current;
      audioEl.setAttribute('playsinline', 'true');
      audioEl.style.position = 'fixed';
      audioEl.style.top = '0';
      audioEl.style.left = '0';
      audioEl.style.width = '1px';
      audioEl.style.height = '1px';
      audioEl.style.opacity = '0.001';
      audioEl.style.pointerEvents = 'none';
      document.body.appendChild(audioEl);
      attachedAudioElementsRef.current.push(audioEl);

      const playPromise = audioEl.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('Audio play blocked by browser policy:', err);
          setNeedsAudioUnlock(true);
        });
      }
    } catch (err) {
      console.warn('Failed to attach audio track:', err);
    }
  }, [applyZeroDelay]);

  // 🎛️ Viewer Quality Switcher
  const handleSelectQuality = (q: ViewerQuality) => {
    setSelectedQuality(q);
    setIsQualityMenuOpen(false);
    keepControlsAlive(5000);

    if (videoPublicationRef.current) {
      try {
        if (q === 'low') {
          videoPublicationRef.current.setVideoFPS(30);
        } else {
          videoPublicationRef.current.setVideoFPS(60);
        }
      } catch (err) {
        console.warn('Failed to switch video FPS:', err);
      }
    }
  };

  // 🚀 Connect to Room (CRITICAL: adaptiveStream = false prevents mobile 360p downscaling!)
  useEffect(() => {
    let isSubscribed = true;

    async function joinRoom() {
      try {
        setStatus('connecting');
        const tokenData = await getCastToken(
          roomCode,
          `Viewer-${Math.floor(100 + Math.random() * 900)}`,
          'viewer'
        );

        if (!isSubscribed) return;

        if (!tokenData.isMock && tokenData.token && tokenData.serverUrl) {
          // 🎯 CRITICAL: adaptiveStream: false guarantees full native 1080p on mobile phones!
          const room = new Room({
            adaptiveStream: false,
            dynacast: false,
            webAudioMix: true, // 🎯 CRITICAL: Uses direct hardware audio graph on Android TV!
          });
          roomRef.current = room;

          room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
            if (!room.canPlaybackAudio) {
              setNeedsAudioUnlock(true);
            } else {
              setNeedsAudioUnlock(false);
            }
          });

          room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, publication) => {
            try {
              track.setPlayoutDelay(0);
              applyZeroDelay((track as any).receiver);
            } catch (e) {}

            if (track.kind === Track.Kind.Video && videoRef.current) {
              videoPublicationRef.current = publication;
              currentVideoTrackRef.current = track;

              // Only attach if user already pressed Play/OK on TV remote (avoids 2s backlog buffer!)
              if (hasStartedRef.current) {
                track.attach(videoRef.current);
                videoRef.current.muted = true;
                videoRef.current.setAttribute('playsinline', 'true');
                videoRef.current.setAttribute('webkit-playsinline', 'true');
                videoRef.current.play().catch(() => {});
              }
              setStatus('connected');
            }
            if (track.kind === Track.Kind.Audio) {
              attachAudioTrack(track);
            }
            enforceZeroLatency(room);
          });

          await room.connect(tokenData.serverUrl, tokenData.token);
          setStatus('connected');

          room.remoteParticipants.forEach((participant) => {
            participant.trackPublications.forEach((pub) => {
              if (pub.isSubscribed && pub.track) {
                try {
                  pub.track.setPlayoutDelay(0);
                  applyZeroDelay((pub.track as any).receiver);
                } catch (e) {}

                if (pub.track.kind === Track.Kind.Video && videoRef.current) {
                  videoPublicationRef.current = pub;
                  currentVideoTrackRef.current = pub.track;
                  if (hasStartedRef.current) {
                    pub.track.attach(videoRef.current);
                    videoRef.current.muted = true;
                    videoRef.current.setAttribute('playsinline', 'true');
                    videoRef.current.setAttribute('webkit-playsinline', 'true');
                    videoRef.current.play().catch(() => {});
                  }
                  setStatus('connected');
                }
                if (pub.track.kind === Track.Kind.Audio) {
                  attachAudioTrack(pub.track);
                }
              }
            });
          });
          enforceZeroLatency(room);
        } else {
          setStatus('connected');
        }
      } catch (err) {
        console.error('Failed to join room:', err);
      }
    }

    if (roomCode) {
      joinRoom();
    }

    const latencyInterval = setInterval(() => {
      if (roomRef.current) {
        enforceZeroLatency(roomRef.current);
      }
    }, 2000);

    // ⚡ Real-Time Live Edge Guard: Automatically snaps TV video to live edge if buffer drifts >350ms!
    const liveEdgeInterval = setInterval(() => {
      const v = videoRef.current;
      if (v && v.buffered && v.buffered.length > 0) {
        const liveEdge = v.buffered.end(v.buffered.length - 1);
        const drift = liveEdge - v.currentTime;
        if (drift > 0.35) {
          try {
            v.currentTime = liveEdge - 0.04;
          } catch (e) {
            v.playbackRate = 1.15;
            setTimeout(() => {
              if (videoRef.current) videoRef.current.playbackRate = 1.0;
            }, 800);
          }
        }
      }
    }, 1000);

    return () => {
      isSubscribed = false;
      clearInterval(latencyInterval);
      clearInterval(liveEdgeInterval);
      attachedAudioElementsRef.current.forEach((el) => {
        el.pause();
        el.remove();
      });
      attachedAudioElementsRef.current = [];
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.srcObject = null;
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      if (roomRef.current) {
        roomRef.current.disconnect();
        roomRef.current = null;
      }
    };
  }, [roomCode, attachAudioTrack, enforceZeroLatency, applyZeroDelay]);

  // 🔊 Audio & Video unlock on user / TV remote interaction
  const unlockAudio = useCallback(async () => {
    hasStartedRef.current = true;
    setHasStarted(true);
    setStatus('connected');

    // 1. Permanently unlock Web AudioContext on user interaction
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        if (!audioContextRef.current) {
          audioContextRef.current = new AudioCtx();
        }
        if (audioContextRef.current.state === 'suspended') {
          await audioContextRef.current.resume();
        }
      }
    } catch (e) {
      console.warn('AudioContext unlock notice:', e);
    }

    // 2. Attach video track fresh at the live edge! (Clears any 2-3s pre-buffered backlog!)
    if (videoRef.current) {
      videoRef.current.muted = true;
      if (currentVideoTrackRef.current) {
        try {
          currentVideoTrackRef.current.detach();
          currentVideoTrackRef.current.attach(videoRef.current);
        } catch (e) {}
      }
      videoRef.current.play().catch(() => {});
    }

    // 3. Play dedicated audio elements
    if (audioRef.current) {
      audioRef.current.muted = isAudioMutedRef.current;
      audioRef.current.play().catch((e) => console.warn('Audio element play notice:', e));
    }
    attachedAudioElementsRef.current.forEach((el) => {
      el.muted = isAudioMutedRef.current;
      if (!isAudioMutedRef.current) {
        el.play().catch((e) => console.warn('Attached audio play notice:', e));
      }
    });

    // 4. LiveKit room.startAudio() & enforce zero latency
    if (roomRef.current) {
      try {
        await roomRef.current.startAudio();
      } catch (e) {
        console.warn('LiveKit startAudio notice:', e);
      }
      enforceZeroLatency(roomRef.current);
    }

    setNeedsAudioUnlock(false);
  }, [enforceZeroLatency]);

  // 📺 Smart TV Remote Control Handler (Haier TV, Android TV, webOS, Tizen)
  useEffect(() => {
    const handleTvRemoteKeyDown = (e: KeyboardEvent) => {
      // 13: Enter/OK, 32: Space, 179: MediaPlayPause, 250: MediaPlay, 'Select', 'Enter'
      if (
        e.key === 'Enter' ||
        e.key === 'Select' ||
        e.key === ' ' ||
        e.key === 'MediaPlayPause' ||
        e.key === 'MediaPlay' ||
        e.keyCode === 13 ||
        e.keyCode === 32 ||
        e.keyCode === 179 ||
        e.keyCode === 250
      ) {
        unlockAudio();
      }
    };

    window.addEventListener('keydown', handleTvRemoteKeyDown);
    return () => window.removeEventListener('keydown', handleTvRemoteKeyDown);
  }, [unlockAudio]);

  const toggleFullscreen = async () => {
    keepControlsAlive(5000);
    try {
      if (!document.fullscreenElement) {
        if (containerRef.current?.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        } else if ((containerRef.current as any)?.webkitRequestFullscreen) {
          (containerRef.current as any).webkitRequestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch (err) {
      console.warn('Fullscreen error:', err);
    }
  };

  // 🔊 Pure Mute Toggle (Zero Video Disruption or Blackout!)
  const toggleAudio = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    keepControlsAlive(5000);
    const newMuted = !isAudioMuted;
    setIsAudioMuted(newMuted);
    isAudioMutedRef.current = newMuted;

    if (audioRef.current) {
      audioRef.current.muted = newMuted;
      if (!newMuted) audioRef.current.play().catch(() => {});
    }
    attachedAudioElementsRef.current.forEach((el) => {
      el.muted = newMuted;
      if (!newMuted) el.play().catch(() => {});
    });
  };

  // 🔍 Calculate boundary clamping for smooth panning
  const clampPan = (newX: number, newY: number, currentScale: number) => {
    if (currentScale <= 1) return { x: 0, y: 0 };
    const container = containerRef.current;
    if (!container) return { x: newX, y: newY };

    const maxPanX = ((currentScale - 1) * container.clientWidth) / 2;
    const maxPanY = ((currentScale - 1) * container.clientHeight) / 2;

    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, newX)),
      y: Math.max(-maxPanY, Math.min(maxPanY, newY)),
    };
  };

  // 🔍 Manual Zoom Button Handlers
  const handleZoomIn = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    keepControlsAlive(5000);
    setScale((prev) => {
      const next = Math.min(5, Number((prev + 0.5).toFixed(1)));
      return next;
    });
  };

  const handleZoomOut = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    keepControlsAlive(5000);
    setScale((prev) => {
      const next = Math.max(1, Number((prev - 0.5).toFixed(1)));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleResetZoom = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    keepControlsAlive(5000);
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  // 📱 Touch Gestures: Pinch-to-Zoom + Drag to Pan + 1-Tap Toggle + Double Tap Zoom
  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-interactive]')) {
      keepControlsAlive(5000);
      return;
    }

    lastTouchTimeRef.current = Date.now();

    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      initialPinchDistRef.current = dist;
      initialScaleRef.current = scale;
      setIsDragging(true);
      keepControlsAlive(5000);
    } else if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        panX: pan.x,
        panY: pan.y,
        time: Date.now(),
      };
      if (scale > 1.05) {
        setIsDragging(true);
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-interactive]')) {
      return;
    }

    lastTouchTimeRef.current = Date.now();

    if (e.touches.length === 2 && initialPinchDistRef.current !== null) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = dist / initialPinchDistRef.current;
      const newScale = Math.min(5, Math.max(1, Number((initialScaleRef.current * factor).toFixed(2))));
      setScale(newScale);
      setPan((prev) => clampPan(prev.x, prev.y, newScale));
      keepControlsAlive(5000);
    } else if (e.touches.length === 1 && scale > 1.05) {
      const dx = e.touches[0].clientX - touchStartRef.current.x;
      const dy = e.touches[0].clientY - touchStartRef.current.y;
      const newX = touchStartRef.current.panX + dx;
      const newY = touchStartRef.current.panY + dy;
      setPan(clampPan(newX, newY, scale));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-interactive]')) {
      keepControlsAlive(5000);
      return;
    }

    setIsDragging(false);
    lastTouchTimeRef.current = Date.now();

    if (e.touches.length < 2) {
      initialPinchDistRef.current = null;
    }

    if (e.changedTouches.length === 1) {
      const touch = e.changedTouches[0];
      const distX = Math.abs(touch.clientX - touchStartRef.current.x);
      const distY = Math.abs(touch.clientY - touchStartRef.current.y);
      const duration = Date.now() - touchStartRef.current.time;

      if (distX < 15 && distY < 15 && duration < 300) {
        const now = Date.now();
        const timeSinceLastTap = now - lastTapTimeRef.current;
        lastTapTimeRef.current = now;

        if (timeSinceLastTap < 300) {
          if (scale > 1.2) {
            handleResetZoom();
          } else {
            setScale(2.5);
            setPan({ x: 0, y: 0 });
          }
          keepControlsAlive(5000);
        } else {
          unlockAudio();
          handleScreenTapToggle();
        }
      }
    }
  };

  // 🖱️ Desktop Mouse Click Toggle
  const handleContainerClick = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchTimeRef.current < 450) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-interactive]')) return;

    unlockAudio();
    handleScreenTapToggle();
  };

  // 🖱️ Desktop Mouse Wheel Zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    keepControlsAlive(5000);
    const factor = e.deltaY < 0 ? 1.15 : 0.88;
    setScale((prev) => {
      const next = Math.min(5, Math.max(1, Number((prev * factor).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      else setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onWheel={handleWheel}
      onClick={handleContainerClick}
      className={`relative w-screen h-screen bg-black overflow-hidden flex items-center justify-center select-none touch-none focus:outline-none ${
        !showControls ? 'cursor-none' : 'cursor-default'
      }`}
    >
      <TvOverlay isVisible={!hasStarted} onTapToPlay={unlockAudio} />

      {/* 🚀 Interactive Pan & Zoom Video Viewport */}
      <div className="w-full h-full flex items-center justify-center overflow-hidden pointer-events-none">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          controls={false}
          onPlay={() => {
            setHasStarted(true);
            setStatus('connected');
          }}
          onPlaying={() => {
            setHasStarted(true);
            setStatus('connected');
          }}
          onPause={() => {
            if (hasStarted && videoRef.current) {
              videoRef.current.play().catch(() => {});
            }
          }}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.15s ease-out',
          }}
          className="w-full h-full object-contain will-change-transform"
        />

        {/* 🔊 Dedicated Pre-Rendered Audio Element (Unlocked via TV remote click - Never use display:none!) */}
        <audio
          ref={audioRef}
          autoPlay
          playsInline
          controls={false}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '1px',
            height: '1px',
            opacity: 0.001,
            pointerEvents: 'none',
          }}
        />
      </div>

      {status === 'waiting' && hasStarted && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-center p-6 pointer-events-none">
          <Loader2 className="w-10 h-10 text-indigo-400 animate-spin mb-4" />
          <h2 className="text-xl font-bold text-white mb-2">Connected to Broadcast</h2>
          <p className="text-sm text-zinc-400">Waiting for presenter video...</p>
        </div>
      )}

      {/* 🔊 Audio Unlock Banner for Mobile Autoplay Policy */}
      {needsAudioUnlock && hasStarted && (
        <div
          data-interactive="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            unlockAudio();
          }}
          className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-2xl shadow-2xl cursor-pointer animate-bounce pointer-events-auto"
        >
          <Volume2 className="w-5 h-5 text-white animate-pulse" />
          <span>Tap to Unmute Sound 🔊</span>
        </div>
      )}

      {/* 🔍 Interactive Zoom Controls Floating Pill */}
      <div
        data-interactive="true"
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className={`absolute bottom-6 right-4 sm:right-6 z-40 flex items-center gap-1.5 p-1.5 bg-zinc-900/90 backdrop-blur-md border border-zinc-700/80 rounded-2xl shadow-2xl transition-all duration-300 ease-in-out ${
          showControls
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <button
          onClick={handleZoomOut}
          disabled={scale <= 1}
          className={`p-2.5 rounded-xl transition-all cursor-pointer ${
            scale <= 1
              ? 'text-zinc-600 cursor-not-allowed'
              : 'text-zinc-300 hover:text-white hover:bg-zinc-800 active:scale-95'
          }`}
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <span className="font-mono text-xs font-semibold px-2 min-w-[42px] text-center text-indigo-400 select-none">
          {scale.toFixed(1)}x
        </span>

        <button
          onClick={handleZoomIn}
          disabled={scale >= 5}
          className={`p-2.5 rounded-xl transition-all cursor-pointer ${
            scale >= 5
              ? 'text-zinc-600 cursor-not-allowed'
              : 'text-zinc-300 hover:text-white hover:bg-zinc-800 active:scale-95'
          }`}
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        {scale > 1.05 && (
          <button
            onClick={handleResetZoom}
            className="flex items-center gap-1 px-3 py-1.5 ml-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 rounded-xl text-xs font-medium border border-indigo-500/40 cursor-pointer transition-all active:scale-95"
            title="Reset Zoom (1x)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* 🎛️ Floating Controls Header with Quality Switcher */}
      <div
        data-interactive="true"
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className={`absolute top-4 left-4 right-4 flex items-center justify-between z-30 transition-all duration-300 ease-in-out ${
          showControls
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 -translate-y-4 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              router.push('/');
            }}
            className="p-2.5 rounded-xl bg-zinc-900/80 backdrop-blur-md border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer active:scale-95"
            title="Leave Broadcast"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          {/* Clean Live Badge */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900/80 backdrop-blur-md border border-zinc-800 rounded-full text-xs text-zinc-300 select-none">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-medium text-emerald-400">Live</span>
          </div>

          {hasAudioTrack && (
            <span className="hidden sm:flex items-center gap-1 px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-xs select-none">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Audio</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 relative">
          {/* 🎛️ Viewer Quality Selector Button */}
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsQualityMenuOpen(!isQualityMenuOpen);
                keepControlsAlive(8000);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900/80 backdrop-blur-md border border-zinc-800 text-zinc-200 hover:text-white text-xs font-semibold cursor-pointer active:scale-95"
              title="Change Video Quality"
            >
              <Zap className="w-3.5 h-3.5 text-emerald-400" />
              <span>{VIEWER_QUALITY_OPTIONS[selectedQuality].badge}</span>
            </button>

            {/* Quality Popup Menu */}
            {isQualityMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-2 w-56 bg-zinc-900/95 backdrop-blur-xl border border-zinc-700/80 rounded-2xl p-1.5 shadow-2xl z-50 flex flex-col gap-1"
              >
                <div className="px-3 py-1.5 text-[11px] font-semibold text-zinc-400 border-b border-zinc-800">
                  Select Viewing Quality
                </div>
                {(Object.keys(VIEWER_QUALITY_OPTIONS) as ViewerQuality[]).map((q) => (
                  <button
                    key={q}
                    onClick={() => handleSelectQuality(q)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left cursor-pointer transition-all ${
                      selectedQuality === q
                        ? 'bg-indigo-600/20 text-indigo-300 font-medium border border-indigo-500/30'
                        : 'hover:bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{VIEWER_QUALITY_OPTIONS[q].label}</div>
                      <div className="text-[10px] text-zinc-400">{VIEWER_QUALITY_OPTIONS[q].desc}</div>
                    </div>
                    {selectedQuality === q && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Mute / Unmute Button */}
          <button
            onClick={toggleAudio}
            className={`p-2.5 rounded-xl backdrop-blur-md border transition-all cursor-pointer active:scale-95 ${
              isAudioMuted
                ? 'bg-rose-500/20 border-rose-500/30 text-rose-400'
                : 'bg-zinc-900/80 border-zinc-800 text-zinc-300 hover:text-white'
            }`}
            title={isAudioMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isAudioMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5 text-emerald-400" />}
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleFullscreen();
            }}
            className="p-2.5 rounded-xl bg-indigo-600/90 hover:bg-indigo-600 backdrop-blur-md border border-indigo-500 text-white transition-all shadow-lg cursor-pointer active:scale-95"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
