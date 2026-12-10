import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  FileText,
  Flag,
  Lock,
  MapPin,
  Mic,
  MicOff,
  MonitorUp,
  Paperclip,
  Phone,
  PhoneOff,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  Video,
  VideoOff,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import {
  apiRequest,
  fetchAuthenticatedBlobUrl,
  fileToBase64,
  subscribeRoomStream,
} from '../services/apiClient.ts';
import {
  CollectionArrangement,
  EvidenceType,
  FoundItemPrivate,
  FoundItemPublic,
  FoundResponse,
  LostItemPrivate,
  LostItemPublic,
  MatchCandidate,
  RecoveryAttachment,
  RecoveryConfirmation,
  RecoveryFeedback,
  RecoveryMessage,
  RecoveryRoom,
  RecoveryTimelineEvent,
  RecoveryWorkflowStatus,
  UserRole,
  VerificationEvidence,
  VerificationSessionPublic,
  VerificationState,
  VideoCallSession,
} from '../types/domain.ts';
import { ImageFallbackFrame, StatusIndicator } from '../components/StatusBadge.tsx';
import { Modal } from '../components/Modal.tsx';

interface RoomBundle {
  room: RecoveryRoom;
  lostItem: LostItemPublic | LostItemPrivate | null;
  foundItem: FoundItemPublic | FoundItemPrivate | null;
  foundResponse: FoundResponse | null;
  match: MatchCandidate | null;
  verificationSession: VerificationSessionPublic | null;
  attachments: RecoveryAttachment[];
  messages: RecoveryMessage[];
  evidence: VerificationEvidence[];
  videoSessions: VideoCallSession[];
  timeline: RecoveryTimelineEvent[];
  arrangement: CollectionArrangement | null;
  confirmation: RecoveryConfirmation | null;
  feedback: RecoveryFeedback[];
  onlineUserIds?: string[];
}

function AuthenticatedAttachmentPreview({ attachment }: { attachment: RecoveryAttachment }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    fetchAuthenticatedBlobUrl(attachment.url)
      .then((url) => {
        if (active) {
          createdUrl = url;
          setBlobUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.url]);

  if (loadError) {
    return (
      <span className="text-xs text-[#64748B]">
        Protected attachment ({attachment.fileName})
      </span>
    );
  }
  if (!blobUrl) {
    return <span className="text-xs text-[#64748B]">Loading {attachment.fileName}...</span>;
  }
  if (attachment.mimeType.startsWith('image/')) {
    return (
      <div className="mt-2 space-y-1.5">
        <img
          src={blobUrl}
          alt={attachment.fileName}
          className="max-h-48 rounded-lg border border-slate-200 object-cover"
        />
        <a
          href={blobUrl}
          download={attachment.fileName}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4F46E5] hover:underline"
        >
          <Download className="w-3 h-3" aria-hidden="true" />
          <span>Download {attachment.fileName}</span>
        </a>
      </div>
    );
  }
  if (attachment.mimeType.startsWith('audio/')) {
    return (
      <div className="mt-2 space-y-1">
        <audio controls src={blobUrl} className="w-full max-w-xs" aria-label={attachment.fileName} />
        <a
          href={blobUrl}
          download={attachment.fileName}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4F46E5] hover:underline"
        >
          <Download className="w-3 h-3" aria-hidden="true" />
          <span>Download audio</span>
        </a>
      </div>
    );
  }
  return (
    <a
      href={blobUrl}
      download={attachment.fileName}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs font-medium text-[#4F46E5] hover:border-[#4F46E5] mt-1.5"
    >
      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
      <span>Download {attachment.fileName}</span>
    </a>
  );
}

function PhotoComparisonStrip({
  label,
  images,
  title,
}: {
  label: string;
  images: string[];
  title: string;
}) {
  const [idx, setIdx] = useState(0);
  const safeImages = images.length > 0 ? images : [];
  const current = safeImages[idx % Math.max(1, safeImages.length)];

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-medium text-[#64748B]">
        <span>{label}</span>
        {safeImages.length > 1 && (
          <span className="font-mono-tabular">
            {(idx % safeImages.length) + 1}/{safeImages.length}
          </span>
        )}
      </div>
      <div className="relative">
        <ImageFallbackFrame
          src={current}
          alt={`${label} - ${title}`}
          title={title}
          className="w-full h-28"
        />
        {safeImages.length > 1 && (
          <div className="absolute inset-x-1.5 top-1/2 -translate-y-1/2 flex justify-between pointer-events-none">
            <button
              type="button"
              aria-label={`Previous ${label} photo`}
              onClick={() => setIdx((p) => (p - 1 + safeImages.length) % safeImages.length)}
              className="pointer-events-auto p-1 rounded-full bg-white/90 border border-slate-200 text-[#0F172A] shadow-xs"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Next ${label} photo`}
              onClick={() => setIdx((p) => (p + 1) % safeImages.length)}
              className="pointer-events-auto p-1 rounded-full bg-white/90 border border-slate-200 text-[#0F172A] shadow-xs"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function RecoveryRoomPage() {
  const { id: roomId } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [bundle, setBundle] = useState<RoomBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Navigation: mobile 3-column switcher + center workspace tabs
  const [mobilePanel, setMobilePanel] = useState<'details' | 'workspace' | 'assistant'>('workspace');
  const [centerTab, setCenterTab] = useState<'chat' | 'verify' | 'video' | 'collection'>('chat');

  // Presence & Typing state
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const typingThrottleRef = useRef<number>(0);

  // Chat state
  const [chatText, setChatText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<RecoveryAttachment[]>([]);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Report Inappropriate Behavior modal
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  // Assistant state
  const [assistantQuestion, setAssistantQuestion] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);

  // Verification Q&A + Evidence state
  const [qaAnswers, setQaAnswers] = useState<Record<string, string>>({});
  const [submittingQa, setSubmittingQa] = useState(false);
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('OLD_PHOTO');
  const [evidenceDesc, setEvidenceDesc] = useState('');
  const [evidenceAttachmentId, setEvidenceAttachmentId] = useState<string | null>(null);
  const [evidenceFileName, setEvidenceFileName] = useState<string | null>(null);
  const [submittingEvidence, setSubmittingEvidence] = useState(false);
  const [adminNotes, setAdminNotes] = useState('Proof and characteristics verified against confidential records.');

  // WebRTC state
  const [videoError, setVideoError] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraIdx, setCameraIdx] = useState(0);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const appliedCandidatesRef = useRef<Set<string>>(new Set());

  // Collection state
  const [colLocation, setColLocation] = useState('Central Security Desk — Student Hub');
  const [colType, setColType] = useState<CollectionArrangement['collectionLocationType']>('COLLEGE_SECURITY');
  const [colInstructions, setColInstructions] = useState('Meet at the staffed campus security counter with student/org ID.');
  const [colDates, setColDates] = useState(new Date().toISOString().slice(0, 10));
  const [colSlots, setColSlots] = useState('14:00 - 17:00');
  const [colContact, setColContact] = useState('In-room encrypted messaging + Security Desk intercom');
  const [colPerson, setColPerson] = useState('Campus Security Officer / Finder');
  const [colHandoverNotes, setColHandoverNotes] = useState('Present pickup PIN and confirm receipt inside Recovery Hub.');
  const [colOwnerNotes, setColOwnerNotes] = useState('');

  // Feedback state
  const [rating, setRating] = useState(5);
  const [counterpartFeedback, setCounterpartFeedback] = useState('');
  const [platformFeedback, setPlatformFeedback] = useState('');
  const [improvementSuggestions, setImprovementSuggestions] = useState('');
  const [thankYouMessage, setThankYouMessage] = useState('');
  const [isPublicAppreciation, setIsPublicAppreciation] = useState(true);
  const [allowItemPhotoPublic, setAllowItemPhotoPublic] = useState(false);
  const initialGateAppliedRef = useRef(false);

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    try {
      const data = await apiRequest<RoomBundle>(`/recovery-rooms/${encodeURIComponent(roomId)}`);
      setBundle(data);
      if (!initialGateAppliedRef.current) {
        initialGateAppliedRef.current = true;
        if (data.room.sessionApproved === false) {
          setCenterTab('verify');
        }
      }
      if (data.onlineUserIds) setOnlineUserIds(data.onlineUserIds);
      if (data.verificationSession?.claimantAnswers) {
        setQaAnswers((prev) =>
          Object.keys(prev).length === 0 ? data.verificationSession!.claimantAnswers : prev
        );
      }
      setError(null);
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/messages/read`, {
        method: 'POST',
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Recovery Hub.');
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    setLoading(true);
    void loadRoom();
  }, [loadRoom]);

  // Auto scroll chat
  useEffect(() => {
    if (centerTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [bundle?.messages.length, centerTab]);

  // Real-time SSE subscription (chat, attachments, presence, typing, evidence, collection, video)
  useEffect(() => {
    if (!roomId) return;
    const unsubscribe = subscribeRoomStream(roomId, (evt) => {
      if (evt.type === 'room:connected' || evt.type === 'presence:updated') {
        const payload = evt.payload as { onlineUserIds?: string[] };
        if (Array.isArray(payload.onlineUserIds)) {
          setOnlineUserIds(payload.onlineUserIds);
        }
        return;
      }

      if (evt.type === 'typing:update') {
        const payload = evt.payload as { userId: string; displayName: string; isTyping: boolean };
        if (user && payload.userId === user.id) return;
        setTypingUsers((prev) => {
          const next = { ...prev };
          if (payload.isTyping) {
            next[payload.userId] = payload.displayName;
          } else {
            delete next[payload.userId];
          }
          return next;
        });
        return;
      }

      setBundle((prev) => {
        if (!prev) return prev;
        if (evt.type === 'message:created') {
          const msg = evt.payload as RecoveryMessage;
          setTypingUsers((t) => {
            const copy = { ...t };
            delete copy[msg.senderUserId];
            return copy;
          });
          if (prev.messages.some((m) => m.id === msg.id)) return prev;
          return { ...prev, messages: [...prev.messages, msg] };
        }
        if (evt.type === 'attachment:uploaded') {
          const att = evt.payload as RecoveryAttachment;
          if (prev.attachments.some((a) => a.id === att.id)) return prev;
          return { ...prev, attachments: [...prev.attachments, att] };
        }
        if (evt.type === 'evidence:updated') {
          const ev = evt.payload as VerificationEvidence;
          const exists = prev.evidence.some((e) => e.id === ev.id);
          return {
            ...prev,
            evidence: exists
              ? prev.evidence.map((e) => (e.id === ev.id ? ev : e))
              : [ev, ...prev.evidence],
          };
        }
        if (evt.type === 'timeline:appended') {
          const tl = evt.payload as RecoveryTimelineEvent;
          if (prev.timeline.some((t) => t.id === tl.id)) return prev;
          return { ...prev, timeline: [...prev.timeline, tl] };
        }
        if (evt.type === 'collection:updated') {
          return { ...prev, arrangement: evt.payload as CollectionArrangement };
        }
        if (evt.type === 'confirmation:updated') {
          return { ...prev, confirmation: evt.payload as RecoveryConfirmation };
        }
        if (evt.type === 'room:updated') {
          return { ...prev, room: evt.payload as RecoveryRoom };
        }
        if (evt.type === 'video:signal') {
          const data = evt.payload as { session: VideoCallSession };
          const exists = prev.videoSessions.some((v) => v.id === data.session.id);
          return {
            ...prev,
            videoSessions: exists
              ? prev.videoSessions.map((v) => (v.id === data.session.id ? data.session : v))
              : [data.session, ...prev.videoSessions],
          };
        }
        return prev;
      });
    });

    return () => unsubscribe();
  }, [roomId, user]);

  const stopMediaResources = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setScreenSharing(false);
    setMicMuted(false);
    setCamOff(false);
  }, []);

  useEffect(() => {
    return () => {
      stopMediaResources();
    };
  }, [stopMediaResources]);

  // Apply remote SDP answer & ICE candidates automatically
  useEffect(() => {
    const latestVideo = bundle?.videoSessions[0];
    const pc = pcRef.current;
    if (!latestVideo || !pc || !user) return;

    if (
      latestVideo.status === 'ACTIVE' &&
      latestVideo.answerSdp &&
      latestVideo.initiatorUserId === user.id &&
      !pc.currentRemoteDescription
    ) {
      try {
        const answer = JSON.parse(latestVideo.answerSdp) as RTCSessionDescriptionInit;
        void pc.setRemoteDescription(new RTCSessionDescription(answer));
      } catch {
        // Ignore malformed SDP
      }
    }

    for (const entry of latestVideo.iceCandidates) {
      if (entry.fromUserId === user.id) continue;
      const key = `${entry.createdAt}|${entry.candidate}`;
      if (appliedCandidatesRef.current.has(key)) continue;
      appliedCandidatesRef.current.add(key);
      try {
        const cand = JSON.parse(entry.candidate) as RTCIceCandidateInit;
        void pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore invalid ICE candidate
      }
    }

    if (latestVideo.status === 'ENDED' || latestVideo.status === 'DECLINED') {
      stopMediaResources();
    }
  }, [bundle?.videoSessions, user, stopMediaResources]);

  const checklist = useMemo(() => {
    if (!bundle) return [];
    const { room, messages, evidence, verificationSession, arrangement, confirmation, feedback } = bundle;
    const isApproved =
      room.status === RecoveryWorkflowStatus.VERIFICATION_APPROVED ||
      room.status === RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING ||
      room.status === RecoveryWorkflowStatus.COLLECTION_SCHEDULED ||
      room.status === RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION ||
      room.status === RecoveryWorkflowStatus.RECOVERED ||
      room.status === RecoveryWorkflowStatus.FEEDBACK_PENDING ||
      room.status === RecoveryWorkflowStatus.CLOSED ||
      verificationSession?.status === VerificationState.APPROVED;

    const hasProof =
      evidence.length > 0 ||
      Boolean(verificationSession?.claimantAnswers && Object.keys(verificationSession.claimantAnswers).length > 0);

    return [
      { label: 'Found Response Matched', done: true },
      { label: 'Private Recovery Hub Active', done: messages.length > 0 },
      { label: 'Ownership Proof / Q&A Submitted', done: hasProof },
      { label: 'Authorized Approval Granted', done: isApproved },
      { label: 'Safe Collection Scheduled', done: Boolean(arrangement?.status === 'ACCEPTED') },
      { label: 'Dual-Party Handover Confirmed', done: Boolean(confirmation?.completed) },
      { label: 'Recovery Feedback Shared', done: feedback.length > 0 },
    ];
  }, [bundle]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-3 h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-6 h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-3 h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !bundle || !user) {
    return (
      <div className="space-y-4">
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error || 'Recovery Hub unavailable.'}
        </div>
        <Link to="/app/recovery-rooms" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F46E5] hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Recovery Hub</span>
        </Link>
      </div>
    );
  }

  const {
    room,
    lostItem,
    foundItem,
    foundResponse,
    messages,
    evidence,
    timeline,
    arrangement,
    confirmation,
    feedback,
    verificationSession,
  } = bundle;

  const isOwner = user.id === room.ownerUserId;
  const isFinder = user.id === room.finderUserId;
  const isAdmin = user.role === UserRole.ORG_ADMIN || user.role === UserRole.PLATFORM_ADMIN;
  const isClaimant = verificationSession && user.id === verificationSession.claimantUserId;
  const latestVideo = bundle.videoSessions[0] || null;
  const ownerOnline = onlineUserIds.includes(room.ownerUserId);
  const finderOnline = onlineUserIds.includes(room.finderUserId);

  const lostImages = lostItem?.imageUrls?.length ? lostItem.imageUrls : room.itemImageUrl ? [room.itemImageUrl] : [];
  const foundImages = foundResponse?.imageUrls?.length
    ? foundResponse.imageUrls
    : foundItem?.imageUrls?.length
      ? foundItem.imageUrls
      : [];

  const isSessionApproved = room.sessionApproved !== false;

  const isVerificationApproved =
    room.status === RecoveryWorkflowStatus.VERIFICATION_APPROVED ||
    room.status === RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING ||
    room.status === RecoveryWorkflowStatus.COLLECTION_SCHEDULED ||
    room.status === RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION ||
    room.status === RecoveryWorkflowStatus.RECOVERED ||
    room.status === RecoveryWorkflowStatus.FEEDBACK_PENDING ||
    room.status === RecoveryWorkflowStatus.CLOSED ||
    verificationSession?.status === VerificationState.APPROVED;

  const isRecovered =
    Boolean(confirmation?.completed) ||
    room.status === RecoveryWorkflowStatus.RECOVERED ||
    room.status === RecoveryWorkflowStatus.FEEDBACK_PENDING ||
    room.status === RecoveryWorkflowStatus.CLOSED;

  const hasSubmittedFeedback = feedback.some((f) => f.authorUserId === user.id);

  // Handlers
  const broadcastTyping = (isTyping: boolean) => {
    if (!roomId) return;
    const now = Date.now();
    if (isTyping && now - typingThrottleRef.current < 1500) return;
    typingThrottleRef.current = now;
    void apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/typing`, {
      method: 'POST',
      body: JSON.stringify({ isTyping }),
    }).catch(() => {});
  };

  const handleAttachFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    scope: 'PUBLIC_ITEM' | 'PRIVATE_VERIFICATION_PHOTO' | 'PRIVATE_DOCUMENT'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !roomId) return;
    setError(null);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiRequest<{ attachment: RecoveryAttachment }>(
        `/recovery-rooms/${encodeURIComponent(roomId)}/attachments`,
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            visibilityScope: scope,
            dataBase64,
          }),
        }
      );
      if (scope === 'PUBLIC_ITEM') {
        setPendingAttachments((prev) => [...prev, res.attachment]);
      } else {
        setEvidenceAttachmentId(res.attachment.id);
        setEvidenceFileName(res.attachment.fileName);
      }
      setStatusNotice(`Uploaded ${file.name} securely.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId || (!chatText.trim() && pendingAttachments.length === 0)) return;
    setSendingMsg(true);
    setError(null);
    try {
      const firstAtt = pendingAttachments[0];
      const msgType = firstAtt
        ? firstAtt.mimeType.startsWith('image/')
          ? 'IMAGE'
          : firstAtt.mimeType.startsWith('audio/')
            ? 'AUDIO'
            : 'DOCUMENT'
        : 'TEXT';
      const created = await apiRequest<{ message: RecoveryMessage }>(
        `/recovery-rooms/${encodeURIComponent(roomId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            messageType: msgType,
            body: chatText.trim() || `Shared attachment: ${firstAtt.fileName}`,
            attachmentIds: pendingAttachments.map((a) => a.id),
          }),
        }
      );
      setBundle((prev) =>
        prev && !prev.messages.some((m) => m.id === created.message.id)
          ? {
              ...prev,
              messages: [...prev.messages, { ...created.message, attachments: pendingAttachments }],
            }
          : prev
      );
      setChatText('');
      setPendingAttachments([]);
      broadcastTyping(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message send failed.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (!roomId) return;
    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingAudio(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is unavailable in this browser environment.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const ext = mimeType === 'audio/ogg' ? 'ogg' : 'webm';
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: mimeType });
        try {
          const dataBase64 = await fileToBase64(file);
          const attRes = await apiRequest<{ attachment: RecoveryAttachment }>(
            `/recovery-rooms/${encodeURIComponent(roomId)}/attachments`,
            {
              method: 'POST',
              body: JSON.stringify({
                fileName: file.name,
                mimeType,
                visibilityScope: 'PUBLIC_ITEM',
                dataBase64,
              }),
            }
          );
          await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/messages`, {
            method: 'POST',
            body: JSON.stringify({
              messageType: 'AUDIO',
              body: 'Voice message clip',
              attachmentIds: [attRes.attachment.id],
            }),
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to send voice note.');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingAudio(true);
    } catch {
      setError('Microphone permission denied or no microphone hardware detected.');
    }
  };

  const handleAssistantAction = async (
    action: 'GUIDE' | 'SUMMARIZE' | 'CHECK_MISSING' | 'HANDOVER_ADVICE'
  ) => {
    if (!roomId) return;
    setAssistantLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: RecoveryMessage }>(
        `/recovery-rooms/${encodeURIComponent(roomId)}/assistant`,
        {
          method: 'POST',
          body: JSON.stringify({ action, question: assistantQuestion.trim() || undefined }),
        }
      );
      setAssistantQuestion('');
      setBundle((prev) =>
        prev && !prev.messages.some((m) => m.id === res.message.id)
          ? { ...prev, messages: [...prev.messages, res.message] }
          : prev
      );
      setCenterTab('chat');
      setMobilePanel('workspace');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI assistant unavailable.');
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleSubmitQaAnswers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationSession) return;
    setSubmittingQa(true);
    setError(null);
    try {
      const res = await apiRequest<{ session: VerificationSessionPublic }>(
        `/verifications/${encodeURIComponent(verificationSession.id)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers: qaAnswers }),
        }
      );
      setStatusNotice(
        `Verification Q&A analyzed (consistency ${res.session.aiConsistencyScore ?? 0}/100) and queued for authorized approval.`
      );
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit Q&A answers.');
    } finally {
      setSubmittingQa(false);
    }
  };

  const handleAdminQaDecision = async (
    decision: VerificationState.APPROVED | VerificationState.ADDITIONAL_EVIDENCE_REQUIRED | VerificationState.REJECTED
  ) => {
    if (!verificationSession) return;
    setError(null);
    try {
      await apiRequest(`/verifications/${encodeURIComponent(verificationSession.id)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNotes: adminNotes }),
      });
      setStatusNotice(`Ownership Q&A status updated to ${decision.replace(/_/g, ' ')}.`);
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Q&A review decision failed.');
    }
  };

  const handleApproveSession = async () => {
    if (!roomId) return;
    setError(null);
    try {
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/approve-session`, {
        method: 'POST',
        body: JSON.stringify({ reviewNotes: adminNotes }),
      });
      setStatusNotice('Recovery Session unlocked! Both participants have been notified.');
      setCenterTab('chat');
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve Recovery Session.');
    }
  };

  const handleSubmitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    setSubmittingEvidence(true);
    setError(null);
    try {
      const res = await apiRequest<{ evidence: VerificationEvidence; room: RecoveryRoom }>(
        `/recovery-rooms/${encodeURIComponent(roomId)}/evidence`,
        {
          method: 'POST',
          body: JSON.stringify({
            evidenceType,
            description: evidenceDesc,
            attachmentId: evidenceAttachmentId,
          }),
        }
      );
      setEvidenceDesc('');
      setEvidenceAttachmentId(null);
      setEvidenceFileName(null);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              room: res.room,
              evidence: [res.evidence, ...prev.evidence.filter((x) => x.id !== res.evidence.id)],
            }
          : prev
      );
      setStatusNotice(`Ownership evidence analyzed (${res.evidence.aiConsistencyScore}/100) and queued for review.`);
      void loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence submission failed.');
    } finally {
      setSubmittingEvidence(false);
    }
  };

  const handleAdminEvidenceDecision = async (
    evId: string,
    decision: 'APPROVED' | 'ADDITIONAL_EVIDENCE_REQUIRED' | 'REJECTED'
  ) => {
    if (!roomId) return;
    setError(null);
    try {
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/evidence/${evId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNotes: adminNotes }),
      });
      setStatusNotice(`Verification decision recorded: ${decision.replace(/_/g, ' ')}.`);
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review decision failed.');
    }
  };

  // WebRTC setup
  const createPeerAndStream = async (callIdForIce?: string) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      throw new Error('Camera/microphone or WebRTC hardware is unavailable in this browser.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    if (navigator.mediaDevices.enumerateDevices) {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setCameraDevices(devices.filter((d) => d.kind === 'videoinput'));
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
    };
    pc.onicecandidate = (event) => {
      if (event.candidate && roomId) {
        void apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/video/signal`, {
          method: 'POST',
          body: JSON.stringify({
            action: 'ICE_CANDIDATE',
            callId: callIdForIce || latestVideo?.id,
            candidate: JSON.stringify(event.candidate.toJSON()),
          }),
        }).catch(() => {});
      }
    };
    return pc;
  };

  const handleStartVideoCall = async () => {
    if (!roomId) return;
    setVideoError(null);
    setCenterTab('video');
    setMobilePanel('workspace');
    try {
      const pc = await createPeerAndStream();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/video/signal`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'START_CALL',
          sdp: JSON.stringify(offer),
        }),
      });
      await loadRoom();
    } catch (err) {
      stopMediaResources();
      setVideoError(
        err instanceof Error
          ? `Unable to start video call: ${err.message}`
          : 'Camera or microphone permission unavailable.'
      );
    }
  };

  const handleAcceptVideoCall = async (call: VideoCallSession) => {
    if (!roomId || !call.offerSdp) return;
    setVideoError(null);
    setCenterTab('video');
    setMobilePanel('workspace');
    try {
      const pc = await createPeerAndStream(call.id);
      const offer = JSON.parse(call.offerSdp) as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/video/signal`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'ACCEPT_CALL',
          callId: call.id,
          sdp: JSON.stringify(answer),
        }),
      });
      await loadRoom();
    } catch (err) {
      stopMediaResources();
      setVideoError(
        err instanceof Error
          ? `Unable to join video call: ${err.message}`
          : 'Camera or microphone permission unavailable.'
      );
    }
  };

  const handleEndOrRejectCall = async (call: VideoCallSession, action: 'END_CALL' | 'REJECT_CALL') => {
    if (!roomId) return;
    stopMediaResources();
    await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/video/signal`, {
      method: 'POST',
      body: JSON.stringify({ action, callId: call.id }),
    });
    await loadRoom();
  };

  const handleToggleMic = () => {
    if (!localStreamRef.current) return;
    const next = !micMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  };

  const handleToggleCam = () => {
    if (!localStreamRef.current) return;
    const next = !camOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  const handleSwitchCamera = async () => {
    if (!localStreamRef.current || !pcRef.current) return;
    try {
      const devices = cameraDevices.length
        ? cameraDevices
        : (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      if (devices.length < 2) {
        setVideoError('Only one camera detected on this device.');
        return;
      }
      const nextIdx = (cameraIdx + 1) % devices.length;
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: devices[nextIdx].deviceId } },
      });
      const newTrack = nextStream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      if (newTrack) localStreamRef.current.addTrack(newTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setCameraIdx(nextIdx);
      setVideoError(null);
    } catch {
      setVideoError('Unable to switch camera input.');
    }
  };

  const handleToggleScreenShare = async () => {
    if (!pcRef.current || !localStreamRef.current) return;
    if (screenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      const camTrack = localStreamRef.current.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && camTrack) await sender.replaceTrack(camTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      setScreenSharing(false);
      return;
    }

    if (!navigator.mediaDevices.getDisplayMedia) {
      setVideoError('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const dispStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = dispStream;
      const screenTrack = dispStream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && screenTrack) {
        await sender.replaceTrack(screenTrack);
      }
      if (localVideoRef.current) localVideoRef.current.srcObject = dispStream;
      screenTrack.onended = () => {
        setScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        if (camTrack && sender) void sender.replaceTrack(camTrack);
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      };
      setScreenSharing(true);
      setVideoError(null);
    } catch {
      setVideoError('Screen share permission was cancelled.');
    }
  };

  const handleProposeCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    setError(null);
    try {
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/collection`, {
        method: 'POST',
        body: JSON.stringify({
          collectionLocation: colLocation,
          collectionLocationType: colType,
          collectionInstructions: colInstructions,
          availableDates: colDates,
          availableTimeSlots: colSlots,
          safeContactMethod: colContact,
          authorizedHandoverPerson: colPerson,
          handoverInstructions: colHandoverNotes,
        }),
      });
      setStatusNotice('Safe collection arrangement proposed to owner.');
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to propose collection details.');
    }
  };

  const handleRespondCollection = async (decision: 'ACCEPTED' | 'CHANGES_REQUESTED') => {
    if (!roomId) return;
    setError(null);
    try {
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/collection/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision, ownerNotes: colOwnerNotes }),
      });
      setStatusNotice(
        decision === 'ACCEPTED'
          ? 'Collection slot confirmed and pickup PIN issued!'
          : 'Change request sent to finder.'
      );
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to respond to collection.');
    }
  };

  const handleConfirmHandover = async () => {
    if (!roomId) return;
    setError(null);
    try {
      const res = await apiRequest<{ confirmation: RecoveryConfirmation }>(
        `/recovery-rooms/${encodeURIComponent(roomId)}/confirm-handover`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setStatusNotice(
        res.confirmation.completed
          ? 'Dual-party confirmation complete — Item Successfully Recovered!'
          : 'Your confirmation has been recorded. Waiting for counterpart confirmation.'
      );
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm handover.');
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    setError(null);
    try {
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({
          overallRating: rating,
          counterpartFeedback,
          platformFeedback,
          improvementSuggestions,
          thankYouMessage,
          isPublicAppreciation,
          allowItemPhotoPublic,
        }),
      });
      setStatusNotice('Thank you! Your recovery feedback has been recorded.');
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit feedback.');
    }
  };

  const handleFlagBehavior = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    try {
      await apiRequest(`/recovery-rooms/${encodeURIComponent(roomId)}/flag-suspicious`, {
        method: 'POST',
        body: JSON.stringify({
          reason: reportReason.trim() || 'Participant reported inappropriate behavior for safety review',
        }),
      });
      setReportModalOpen(false);
      setReportReason('');
      setStatusNotice('Safety report submitted for administrator review.');
      await loadRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit safety report.');
    }
  };

  const typingNames = Object.values(typingUsers);

  return (
    <div className="space-y-4">
      {/* Top Recovery Hub Header Bar */}
      <header className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/app/recovery-rooms"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Recovery Hub</span>
            </Link>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="font-mono-tabular text-xs font-semibold text-[#4F46E5] truncate">
              FINDLY RECOVERY SESSION · #{room.id} · {room.investigationId}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200 font-mono-tabular text-xs font-semibold text-[#4F46E5]">
              {room.matchScore}% Similarity
            </span>
            <button
              type="button"
              disabled={!isSessionApproved}
              onClick={() => {
                setCenterTab('video');
                setMobilePanel('workspace');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 disabled:opacity-45 text-xs font-semibold text-white transition-colors"
            >
              <Video className="w-3.5 h-3.5" aria-hidden="true" />
              <span>START VIDEO CALL</span>
            </button>
            <button
              type="button"
              disabled={room.suspiciousFlagged}
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-red-300 text-xs font-medium text-[#64748B] hover:text-red-700 disabled:opacity-50"
            >
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{room.suspiciousFlagged ? 'Reported for Review' : 'Report Behavior'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <ImageFallbackFrame
              src={room.itemImageUrl || undefined}
              alt={room.itemName}
              title={room.itemName}
              className="w-12 h-12 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold text-[#0F172A] truncate">{room.itemName}</h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B] mt-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${ownerOnline ? 'bg-emerald-500' : 'bg-slate-300'}`}
                    aria-hidden="true"
                  />
                  Owner: <strong className="text-[#0F172A]">{room.ownerDisplayName}</strong>
                  <span>({ownerOnline ? 'Online' : 'Offline'})</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${finderOnline ? 'bg-emerald-500' : 'bg-slate-300'}`}
                    aria-hidden="true"
                  />
                  Finder: <strong className="text-[#0F172A]">{room.finderDisplayName}</strong>
                  <span>({finderOnline ? 'Online' : 'Offline'})</span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <StatusIndicator label={room.status} />
            {room.suspiciousFlagged && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Safety Review Active
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Incoming Ringing Banner */}
      {latestVideo && latestVideo.status === 'RINGING' && latestVideo.initiatorUserId !== user.id && (
        <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[#0F172A]">
            <Phone className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
            <span>Incoming live video verification call in this Recovery Hub.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleAcceptVideoCall(latestVideo)}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
            >
              Accept Video Call
            </button>
            <button
              type="button"
              onClick={() => handleEndOrRejectCall(latestVideo, 'REJECT_CALL')}
              className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {statusNotice && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {statusNotice}
        </div>
      )}
      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Initial Verification Gate Banner */}
      {!isSessionApproved && (
        <div className="p-4 sm:p-5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-amber-950 flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>Verification Required Before Entering Recovery Session</span>
            </p>
            <p className="text-xs text-amber-900">
              FINDLY AI scored this match at <strong className="font-mono-tabular">{room.matchScore}%</strong>. Private messaging, video calls, and collection unlock after initial ownership verification and reviewer approval.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCenterTab('verify');
                setMobilePanel('workspace');
              }}
              className="px-3.5 py-2 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              Complete Verification
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={handleApproveSession}
                className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
              >
                Approve &amp; Open Recovery Session
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile / Tablet Panel Switcher */}
      <div
        role="group"
        aria-label="Recovery workspace sections"
        className="lg:hidden flex gap-1 p-1 bg-white border border-slate-200 rounded-xl"
      >
        {[
          { id: 'details', label: 'Details & Timeline' },
          { id: 'workspace', label: 'Workspace' },
          { id: 'assistant', label: 'AI Assistant' },
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={mobilePanel === p.id}
            onClick={() => setMobilePanel(p.id as typeof mobilePanel)}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              mobilePanel === p.id ? 'bg-[#0F172A] text-white' : 'text-[#64748B]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* 3-PANEL RECOVERY HUB WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL: Item Details, Match Analysis & Timeline */}
        <aside
          aria-label="Item details and timeline"
          className={`lg:col-span-3 space-y-5 ${mobilePanel === 'details' ? 'block' : 'hidden lg:block'}`}
        >
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">Item Comparison</h2>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
              <PhotoComparisonStrip label="Lost Item" images={lostImages} title={room.itemName} />
              <PhotoComparisonStrip label="Found Report" images={foundImages} title={room.itemName} />
            </div>

            {lostItem && (
              <dl className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Category</dt>
                  <dd className="font-medium text-[#0F172A]">{lostItem.category}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Color / Brand</dt>
                  <dd className="font-medium text-[#0F172A]">
                    {[lostItem.color, lostItem.brand].filter(Boolean).join(' · ') || 'Unspecified'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#64748B]">Lost Location</dt>
                  <dd className="font-medium text-[#0F172A] text-right">{lostItem.location}</dd>
                </div>
                {(foundResponse || foundItem) && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64748B]">Found Location</dt>
                    <dd className="font-medium text-[#0F172A] text-right">
                      {foundResponse?.foundLocation || foundItem?.foundLocation}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#0F172A]">Match Analysis</h2>
              <span className="font-mono-tabular text-xs font-semibold text-[#4F46E5]">
                {room.matchScore}% Similarity
              </span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                { label: 'Image (30%)', val: room.matchBreakdown.imageSimilarity },
                { label: 'Description (25%)', val: room.matchBreakdown.descriptionSimilarity },
                { label: 'Category (15%)', val: room.matchBreakdown.categoryMatch },
                { label: 'Location (15%)', val: room.matchBreakdown.locationRelevance },
                { label: 'Timestamp (10%)', val: room.matchBreakdown.timestampRelevance },
                { label: 'Brand & Color (5%)', val: room.matchBreakdown.brandAndColor },
              ].map((s) => (
                <div key={s.label} className="space-y-1">
                  <div className="flex justify-between text-[#64748B]">
                    <span>{s.label}</span>
                    <span className="font-mono-tabular font-medium text-[#0F172A]">{s.val}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#4F46E5]"
                      style={{ width: `${Math.min(100, Math.max(0, s.val))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed pt-1">{room.matchExplanation}</p>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">Recovery Timeline</h2>
            <ol className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {timeline.map((evt) => (
                <li key={evt.id} className="border-l-2 border-indigo-200 pl-3 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#0F172A] flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#4F46E5]" aria-hidden="true" />
                      {evt.title}
                    </span>
                    <span className="font-mono-tabular text-[#64748B]">
                      {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] leading-snug">{evt.description}</p>
                </li>
              ))}
            </ol>
          </section>
        </aside>

        {/* CENTER PANEL: Collaboration, Chat, Verify Ownership, Video Call, Collection & Handover */}
        <section
          aria-label="Recovery workspace"
          className={`lg:col-span-6 space-y-4 ${mobilePanel === 'workspace' ? 'block' : 'hidden lg:block'}`}
        >
          {/* Center Workspace Navigation Tabs */}
          <div
            role="tablist"
            aria-label="Workspace tools"
            className="flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-xs"
          >
            {[
              { key: 'chat', label: 'Chat & Files' },
              { key: 'verify', label: `Verify Ownership (${evidence.length})` },
              { key: 'video', label: 'Video Call' },
              { key: 'collection', label: 'Collection & Handover' },
            ].map((tab) => (
              <button
                key={tab.key}
                role="tab"
                type="button"
                aria-selected={centerTab === tab.key}
                onClick={() => setCenterTab(tab.key as typeof centerTab)}
                className={`flex-1 min-w-[110px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  centerTab === tab.key
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* CENTER TAB 1: REAL-TIME CHAT & FILE SHARING */}
          {centerTab === 'chat' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#0F172A]">
                    Private Two-Party Conversation
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Messages and shared files stay restricted to room participants and authorized reviewers.
                  </p>
                </div>
                <span className="text-[11px] font-mono-tabular font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  Live Stream
                </span>
              </div>

              <div className="space-y-3 max-h-[470px] overflow-y-auto pr-1">
                {messages.map((m) => {
                  const isSelf = m.senderUserId === user.id;
                  const isAi = m.senderRole === 'AI_ASSISTANT';
                  return (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-xl border ${
                        isAi
                          ? 'bg-indigo-50/70 border-indigo-200'
                          : isSelf
                            ? 'bg-[#0F172A] border-[#0F172A] text-white ml-8'
                            : 'bg-[#F8FAFC] border-slate-200 mr-8'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between gap-2 text-[11px] ${
                          isSelf && !isAi ? 'text-slate-300' : 'text-[#64748B]'
                        }`}
                      >
                        <span className={`font-semibold ${isSelf && !isAi ? 'text-white' : 'text-[#0F172A]'}`}>
                          {isAi && <Bot className="w-3.5 h-3.5 inline mr-1 text-[#4F46E5]" aria-hidden="true" />}
                          {m.senderDisplayName} · {m.senderRole.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono-tabular">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {m.readByUserIds.length > 1 ? ' · Read' : ''}
                        </span>
                      </div>
                      <p
                        className={`text-sm mt-1 whitespace-pre-wrap leading-relaxed ${
                          isSelf && !isAi ? 'text-white' : 'text-[#0F172A]'
                        }`}
                      >
                        {m.body}
                      </p>
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="mt-2 space-y-2">
                          {m.attachments.map((att) => (
                            <AuthenticatedAttachmentPreview key={att.id} attachment={att} />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {typingNames.length > 0 && (
                <p className="text-xs text-[#4F46E5] font-medium" aria-live="polite">
                  {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
                </p>
              )}

              {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs text-[#4F46E5]">
                  {pendingAttachments.map((a) => (
                    <span key={a.id} className="px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200">
                      Attached: {a.fileName}
                    </span>
                  ))}
                </div>
              )}

              {!isSessionApproved && !isAdmin ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Messaging and file attachments are locked until initial ownership verification unlocks this Recovery Session.
                  </span>
                  <button
                    type="button"
                    onClick={() => setCenterTab('verify')}
                    className="px-3 py-1.5 rounded-lg bg-[#0F172A] text-white font-semibold"
                  >
                    Go to Verify Ownership
                  </button>
                </div>
              ) : (
                <>
                  <form onSubmit={handleSendChat} className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    <label
                      htmlFor="room-chat-attachment"
                      aria-label="Attach image or PDF"
                      className="p-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-slate-300 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      title="Attach image or PDF"
                    >
                      <Paperclip className="w-4 h-4" aria-hidden="true" />
                    </label>
                    <input
                      id="room-chat-attachment"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => handleAttachFile(e, 'PUBLIC_ITEM')}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      onClick={handleToggleVoiceRecord}
                      aria-label={recordingAudio ? 'Stop voice recording' : 'Record voice note'}
                      aria-pressed={recordingAudio}
                      className={`p-2.5 rounded-lg border ${
                        recordingAudio
                          ? 'bg-red-50 border-red-300 text-red-700'
                          : 'bg-[#F8FAFC] border-slate-200 text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {recordingAudio ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
                    </button>
                    <input
                      type="text"
                      aria-label="Write a message inside this Recovery Hub"
                      value={chatText}
                      onChange={(e) => {
                        setChatText(e.target.value);
                        broadcastTyping(e.target.value.trim().length > 0);
                      }}
                      onBlur={() => broadcastTyping(false)}
                      placeholder="Write a message inside this Recovery Hub..."
                      className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A] placeholder:text-[#64748B]"
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-xs font-semibold text-white transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Send</span>
                    </button>
                  </form>

                  <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-1">
                    <span>Never share passwords, banking PINs, or private home addresses.</span>
                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      className="text-red-700 hover:underline font-medium"
                    >
                      Report Inappropriate Behavior
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* CENTER TAB 2: OWNERSHIP VERIFICATION (Q&A + EVIDENCE PROOF) */}
          {centerTab === 'verify' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-6 shadow-xs">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                  Verify Ownership
                </h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Answer private verification questions and upload supporting proof (receipts, prior photos, serial evidence). Approvals remain human-confirmed.
                </p>
              </div>

              {/* Q&A Challenge Section */}
              {verificationSession && (
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      Ownership Q&amp;A Verification ({verificationSession.id})
                    </h3>
                    <StatusIndicator label={verificationSession.status} />
                  </div>

                  <form onSubmit={handleSubmitQaAnswers} className="space-y-3">
                    {verificationSession.questions.map((q, idx) => (
                      <div key={q.id} className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                        <label htmlFor={`hub-qa-${q.id}`} className="block text-xs font-semibold text-[#0F172A]">
                          {idx + 1}. {q.prompt}
                        </label>
                        <p className="text-[11px] text-[#64748B]">Hint: {q.hint}</p>
                        <input
                          id={`hub-qa-${q.id}`}
                          type="text"
                          required
                          disabled={
                            !isClaimant ||
                            verificationSession.status === VerificationState.APPROVED ||
                            verificationSession.status === VerificationState.REJECTED
                          }
                          value={qaAnswers[q.id] || ''}
                          onChange={(e) => setQaAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                          placeholder="Enter answer from personal knowledge of the item"
                          className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A] disabled:opacity-70"
                        />
                      </div>
                    ))}
                    {isClaimant &&
                      verificationSession.status !== VerificationState.APPROVED &&
                      verificationSession.status !== VerificationState.REJECTED && (
                        <button
                          type="submit"
                          disabled={submittingQa}
                          className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                        >
                          {submittingQa ? 'Evaluating Answers...' : 'Submit Q&A Answers'}
                        </button>
                      )}
                  </form>

                  {verificationSession.aiConsistencyScore !== null && (
                    <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs space-y-1">
                      <p className="font-semibold text-[#4F46E5]">
                        Q&amp;A Consistency Score: {verificationSession.aiConsistencyScore}/100
                      </p>
                      <p className="text-[#64748B]">{verificationSession.aiRecommendation}</p>
                    </div>
                  )}

                  {isAdmin &&
                    verificationSession.status !== VerificationState.APPROVED &&
                    verificationSession.status !== VerificationState.REJECTED && (
                      <div className="pt-2 border-t border-slate-200 space-y-2">
                        <input
                          type="text"
                          value={adminNotes}
                          onChange={(e) => setAdminNotes(e.target.value)}
                          placeholder="Reviewer verification decision notes..."
                          className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-[#0F172A]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdminQaDecision(VerificationState.APPROVED)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
                          >
                            Approve Q&amp;A Ownership
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminQaDecision(VerificationState.ADDITIONAL_EVIDENCE_REQUIRED)}
                            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-xs font-semibold text-white"
                          >
                            Request More Proof
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminQaDecision(VerificationState.REJECTED)}
                            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                          >
                            Reject Claim
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              )}

              {/* Evidence Upload Form */}
              <form onSubmit={handleSubmitEvidence} className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">Upload Private Ownership Proof</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ev-type" className="block text-xs font-medium text-[#64748B] mb-1">
                      Evidence Type
                    </label>
                    <select
                      id="ev-type"
                      value={evidenceType}
                      onChange={(e) => setEvidenceType(e.target.value as EvidenceType)}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                    >
                      <option value="OLD_PHOTO">Old Photograph of Item</option>
                      <option value="PURCHASE_RECEIPT">Purchase Invoice / Receipt</option>
                      <option value="WARRANTY_DOC">Warranty Document</option>
                      <option value="SERIAL_EVIDENCE">Serial / Model Number Evidence</option>
                      <option value="UNIQUE_STICKER">Unique Sticker / Skin / Engraving</option>
                      <option value="IDENTIFYING_MARK">Hidden Identifying Mark</option>
                      <option value="ACCESSORY">Matching Charger / Case / Accessory</option>
                    </select>
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-[#64748B] mb-1">
                      Private Proof File (Image or PDF)
                    </span>
                    <label
                      htmlFor="ev-private-file"
                      className="inline-flex items-center gap-2 w-full px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs text-[#0F172A] cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                      <span className="truncate">{evidenceFileName || 'Upload Private Photo or PDF'}</span>
                    </label>
                    <input
                      id="ev-private-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => handleAttachFile(e, 'PRIVATE_VERIFICATION_PHOTO')}
                      className="sr-only"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="ev-desc" className="block text-xs font-medium text-[#64748B] mb-1">
                    Supporting Ownership Details *
                  </label>
                  <textarea
                    id="ev-desc"
                    required
                    minLength={6}
                    rows={2}
                    value={evidenceDesc}
                    onChange={(e) => setEvidenceDesc(e.target.value)}
                    placeholder="Explain how this proof matches your item (e.g., robotics sticker, invoice date, serial fragment)..."
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingEvidence}
                  className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-xs font-semibold text-white"
                >
                  {submittingEvidence ? 'Analyzing Proof...' : 'Submit Ownership Proof'}
                </button>
              </form>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#0F172A]">Submitted Evidence &amp; AI Assessment</h3>
                {evidence.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No ownership evidence uploaded yet.</p>
                ) : (
                  evidence.map((ev) => {
                    const att = bundle.attachments.find((a) => a.id === ev.attachmentId);
                    return (
                      <div key={ev.id} className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0F172A]">
                            {ev.evidenceType.replace(/_/g, ' ')} · {ev.submittedByName} ({ev.submittedByRole})
                          </span>
                          <StatusIndicator label={ev.reviewDecision} />
                        </div>
                        <p className="text-sm text-[#0F172A]">{ev.description}</p>
                        {att && <AuthenticatedAttachmentPreview attachment={att} />}
                        <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs space-y-1">
                          <p className="text-[#4F46E5] font-semibold">
                            AI Relevance Summary (Consistency {ev.aiConsistencyScore}/100):
                          </p>
                          <p className="text-[#64748B]">{ev.aiRelevanceSummary}</p>
                          <p className="text-[#0F172A]">{ev.aiRecommendation}</p>
                        </div>
                        {isAdmin && ev.reviewDecision === 'PENDING' && (
                          <div className="pt-2 border-t border-slate-200 space-y-2">
                            <input
                              type="text"
                              value={adminNotes}
                              onChange={(e) => setAdminNotes(e.target.value)}
                              placeholder="Reviewer decision note..."
                              className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-[#0F172A]"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleAdminEvidenceDecision(ev.id, 'APPROVED')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
                              >
                                Approve Ownership
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdminEvidenceDecision(ev.id, 'ADDITIONAL_EVIDENCE_REQUIRED')}
                                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-xs font-semibold text-white"
                              >
                                Request More Proof
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAdminEvidenceDecision(ev.id, 'REJECTED')}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* CENTER TAB 3: LIVE VIDEO VERIFICATION */}
          {centerTab === 'video' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                    Live Video Verification
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Peer-to-peer WebRTC inspection inside Recovery Hub #{room.id}. Verify distinguishing marks live before collection.
                  </p>
                </div>
                {latestVideo && <StatusIndicator label={latestVideo.status} />}
              </div>

              {videoError && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {videoError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-medium text-[#64748B]">
                    {screenSharing ? 'Your Shared Screen' : 'Your Camera'}
                  </p>
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-48 rounded-lg bg-slate-900 object-cover"
                  />
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-medium text-[#64748B]">Counterpart Live Video</p>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-48 rounded-lg bg-slate-900 object-cover"
                  />
                </div>
              </div>

              {!isSessionApproved ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  Live video verification is locked until initial ownership verification unlocks this Recovery Session.
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  {(!latestVideo || latestVideo.status === 'ENDED' || latestVideo.status === 'DECLINED') && (
                    <button
                      type="button"
                      onClick={handleStartVideoCall}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                    >
                      <Phone className="w-4 h-4" aria-hidden="true" />
                      <span>Start Video Verification</span>
                    </button>
                  )}
                {latestVideo && latestVideo.status === 'RINGING' && latestVideo.initiatorUserId !== user.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAcceptVideoCall(latestVideo)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
                    >
                      <Phone className="w-4 h-4" aria-hidden="true" />
                      <span>Accept Video Verification</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEndOrRejectCall(latestVideo, 'REJECT_CALL')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                    >
                      <PhoneOff className="w-4 h-4" aria-hidden="true" />
                      <span>Decline</span>
                    </button>
                  </>
                )}
                {latestVideo && (latestVideo.status === 'RINGING' || latestVideo.status === 'ACTIVE') && (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs font-medium text-[#0F172A]"
                    >
                      {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      <span>{micMuted ? 'Unmute Mic' : 'Mute Mic'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleCam}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs font-medium text-[#0F172A]"
                    >
                      {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                      <span>{camOff ? 'Enable Camera' : 'Disable Camera'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs font-medium text-[#0F172A]"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Switch Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleScreenShare}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
                        screenSharing
                          ? 'bg-indigo-50 border-indigo-200 text-[#4F46E5]'
                          : 'bg-[#F8FAFC] border-slate-200 text-[#0F172A]'
                      }`}
                    >
                      <MonitorUp className="w-4 h-4" />
                      <span>{screenSharing ? 'Stop Share' : 'Share Screen'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEndOrRejectCall(latestVideo, 'END_CALL')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                    >
                      <PhoneOff className="w-4 h-4" />
                      <span>End Call</span>
                    </button>
                  </>
                )}
              </div>
              )}
              <p className="text-[11px] text-[#64748B]">
                Peer-to-peer WebRTC uses public STUN signaling. Strict corporate or symmetric NAT firewalls may require TURN relay infrastructure in production.
              </p>
            </div>
          )}

          {/* CENTER TAB 4: COLLECTION ARRANGEMENT, HANDOVER & RECOVERY CELEBRATION */}
          {centerTab === 'collection' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0F172A]">
                    ARRANGE ITEM COLLECTION
                  </h2>
                  <p className="text-xs text-[#64748B] mt-1">
                    Safe public desk handover, verified pickup PIN, dual-party completion confirmation, and appreciation feedback.
                  </p>
                </div>
                {!isVerificationApproved && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    Locked until verification approved
                  </span>
                )}
              </div>

              {isRecovered && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" aria-hidden="true" />
                    <div>
                      <h3 className="font-display text-base font-bold text-emerald-950">
                        Item Successfully Recovered
                      </h3>
                      <p className="text-xs text-emerald-800">
                        {confirmation?.recoverySummary || `${room.itemName} recovery confirmed by both owner and finder.`}
                      </p>
                    </div>
                  </div>

                  {(isOwner || isFinder) && !hasSubmittedFeedback ? (
                    <form onSubmit={handleSubmitFeedback} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                      <h4 className="font-display text-sm font-bold text-[#0F172A]">
                        HOW WAS YOUR EXPERIENCE WITH FINDLY AI?
                      </h4>
                      <div role="group" aria-label="Overall rating" className="flex items-center gap-1.5">
                        <span className="text-xs text-[#64748B] mr-2">Overall Rating:</span>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            aria-label={`${star} star${star > 1 ? 's' : ''}`}
                            aria-pressed={star <= rating}
                            onClick={() => setRating(star)}
                            className={`p-0.5 ${star <= rating ? 'text-amber-500' : 'text-slate-300'}`}
                          >
                            <Star className="w-5 h-5 fill-current" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Feedback on Counterpart *</label>
                          <input
                            type="text"
                            required
                            minLength={3}
                            value={counterpartFeedback}
                            onChange={(e) => setCounterpartFeedback(e.target.value)}
                            placeholder="Helpful, honest, punctual..."
                            className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Feedback on FINDLY AI *</label>
                          <input
                            type="text"
                            required
                            minLength={3}
                            value={platformFeedback}
                            onChange={(e) => setPlatformFeedback(e.target.value)}
                            placeholder="Verification and Recovery Hub worked smoothly..."
                            className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-[#64748B] mb-1">Suggestions for Improvement (Optional)</label>
                        <input
                          type="text"
                          value={improvementSuggestions}
                          onChange={(e) => setImprovementSuggestions(e.target.value)}
                          placeholder="How can FINDLY AI improve the recovery workflow?"
                          className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#64748B] mb-1">Thank You Note</label>
                        <textarea
                          rows={2}
                          value={thankYouMessage}
                          onChange={(e) => setThankYouMessage(e.target.value)}
                          placeholder="Write a thank-you note..."
                          className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs text-[#64748B]">
                          <input
                            type="checkbox"
                            checked={isPublicAppreciation}
                            onChange={(e) => setIsPublicAppreciation(e.target.checked)}
                          />
                          <span>Display thank-you note safely in &ldquo;COMMUNITY SUCCESS STORIES&rdquo; (no private details shared)</span>
                        </label>
                        {isPublicAppreciation && (
                          <label className="flex items-center gap-2 text-xs text-[#64748B] pl-5">
                            <input
                              type="checkbox"
                              checked={allowItemPhotoPublic}
                              onChange={(e) => setAllowItemPhotoPublic(e.target.checked)}
                            />
                            <span>Allow recovered item photo to appear in Community Success Stories</span>
                          </label>
                        )}
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white"
                      >
                        Submit Thank You &amp; Feedback
                      </button>
                    </form>
                  ) : feedback.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {feedback.map((fb) => (
                        <div key={fb.id} className="bg-white border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
                          <div className="flex justify-between text-[#0F172A] font-semibold">
                            <span>{fb.authorDisplayName} ({fb.authorRole})</span>
                            <span className="text-amber-600 font-mono-tabular">{fb.overallRating}/5</span>
                          </div>
                          <p className="text-[#64748B]">{fb.thankYouMessage || fb.counterpartFeedback}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}

              {!isVerificationApproved ? (
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#64748B]">
                  Collection arrangement unlocks automatically once ownership verification is approved by an authorized reviewer. Submit Q&amp;A responses or proof in &ldquo;Verify Ownership&rdquo; first.
                </div>
              ) : (
                <>
                  {arrangement && (
                    <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F172A] flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
                          {arrangement.collectionLocation}
                        </span>
                        <StatusIndicator label={arrangement.status} />
                      </div>
                      <p className="text-xs text-[#64748B]">
                        Type: {arrangement.collectionLocationType.replace(/_/g, ' ')} · Dates: {arrangement.availableDates} · Slots: {arrangement.availableTimeSlots}
                      </p>
                      <p className="text-xs text-[#0F172A]">
                        Authorized Handover Person: <strong>{arrangement.authorizedHandoverPerson}</strong> · Contact: {arrangement.safeContactMethod}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {arrangement.collectionInstructions} {arrangement.handoverInstructions}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded font-medium ${
                            arrangement.ownerConfirmed || arrangement.status === 'ACCEPTED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-white text-[#64748B] border border-slate-200'
                          }`}
                        >
                          Owner Confirmed: {arrangement.ownerConfirmed || arrangement.status === 'ACCEPTED' ? 'Yes' : 'Pending'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-medium ${
                            arrangement.finderConfirmed !== false
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-white text-[#64748B] border border-slate-200'
                          }`}
                        >
                          Finder Confirmed: {arrangement.finderConfirmed !== false ? 'Yes' : 'Pending'}
                        </span>
                      </div>
                      {arrangement.pickupPin && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between">
                          <span>Verified Pickup PIN:</span>
                          <strong className="font-mono-tabular text-sm text-emerald-700">{arrangement.pickupPin}</strong>
                        </div>
                      )}

                      {isOwner && arrangement.status !== 'ACCEPTED' && (
                        <div className="pt-3 border-t border-slate-200 space-y-2.5">
                          <input
                            type="text"
                            value={colOwnerNotes}
                            onChange={(e) => setColOwnerNotes(e.target.value)}
                            placeholder="Optional note or preferred time adjustment..."
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-[#0F172A]"
                          />
                          <div className="flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleRespondCollection('ACCEPTED')}
                              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              Accept Collection Slot
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRespondCollection('CHANGES_REQUESTED')}
                              className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#0F172A]"
                            >
                              Request Alternative Slot
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {(isFinder || isAdmin) && !isRecovered && (
                    <form onSubmit={handleProposeCollection} className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3">
                      <h3 className="text-sm font-semibold text-[#0F172A]">
                        {arrangement ? 'Update Collection Proposal' : 'Propose Safe Public Collection Details'}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Public Collection Location *</label>
                          <input
                            type="text"
                            required
                            value={colLocation}
                            onChange={(e) => setColLocation(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Location Category</label>
                          <select
                            value={colType}
                            onChange={(e) => setColType(e.target.value as CollectionArrangement['collectionLocationType'])}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                          >
                            <option value="COLLEGE_SECURITY">College Security Office</option>
                            <option value="UNIVERSITY_LOST_FOUND">University Lost &amp; Found Desk</option>
                            <option value="ORG_RECEPTION">Organization Reception</option>
                            <option value="AIRPORT_DESK">Airport Desk</option>
                            <option value="PUBLIC_COUNTER">Verified Public Counter</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Available Dates *</label>
                          <input
                            type="text"
                            required
                            value={colDates}
                            onChange={(e) => setColDates(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Available Time Slots *</label>
                          <input
                            type="text"
                            required
                            value={colSlots}
                            onChange={(e) => setColSlots(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Authorized Handover Person *</label>
                          <input
                            type="text"
                            required
                            value={colPerson}
                            onChange={(e) => setColPerson(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#64748B] mb-1">Safe Contact Method *</label>
                          <input
                            type="text"
                            required
                            value={colContact}
                            onChange={(e) => setColContact(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-[#64748B] mb-1">Collection Instructions *</label>
                        <input
                          type="text"
                          required
                          value={colInstructions}
                          onChange={(e) => setColInstructions(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-[#0F172A]"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-xs font-semibold text-white"
                      >
                        Save &amp; Propose Collection Details
                      </button>
                    </form>
                  )}

                  {/* Dual-Party Handover Confirmation */}
                  <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      Dual-Party Recovery Confirmation
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
                        <span className="text-[#64748B]">Owner Confirmation</span>
                        <span className={confirmation?.ownerConfirmed ? 'text-emerald-700 font-semibold' : 'text-[#64748B]'}>
                          {confirmation?.ownerConfirmed ? 'Confirmed' : 'Pending'}
                        </span>
                      </div>
                      <div className="p-3 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
                        <span className="text-[#64748B]">Finder Confirmation</span>
                        <span className={confirmation?.finderConfirmed ? 'text-emerald-700 font-semibold' : 'text-[#64748B]'}>
                          {confirmation?.finderConfirmed ? 'Confirmed' : 'Pending'}
                        </span>
                      </div>
                    </div>
                    {(isOwner || isFinder) && !isRecovered && (
                      <button
                        type="button"
                        disabled={(isOwner && confirmation?.ownerConfirmed) || (isFinder && confirmation?.finderConfirmed)}
                        onClick={handleConfirmHandover}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        {isOwner
                          ? confirmation?.ownerConfirmed
                            ? 'Receipt Confirmed — Awaiting Finder'
                            : 'I HAVE RECEIVED MY ITEM.'
                          : confirmation?.finderConfirmed
                            ? 'Handover Confirmed — Awaiting Owner'
                            : 'I HAVE HANDED OVER THE ITEM.'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </section>

        {/* RIGHT PANEL: AI Assistant, Verification Checklist & Status */}
        <aside
          aria-label="AI assistant and verification checklist"
          className={`lg:col-span-3 space-y-5 ${mobilePanel === 'assistant' ? 'block' : 'hidden lg:block'}`}
        >
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 shadow-xs">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#4F46E5]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-[#0F172A]">
                FINDLY Verification Assistant
              </h2>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Guides next recovery steps, summarizes messages, checks missing proof, and advises safe public handover without revealing confidential answers.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={assistantLoading}
                onClick={() => handleAssistantAction('GUIDE')}
                className="px-2.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-[#4F46E5] text-xs font-medium text-[#0F172A]"
              >
                Guide Next Step
              </button>
              <button
                type="button"
                disabled={assistantLoading}
                onClick={() => handleAssistantAction('SUMMARIZE')}
                className="px-2.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-[#4F46E5] text-xs font-medium text-[#0F172A]"
              >
                Summarize Chat
              </button>
              <button
                type="button"
                disabled={assistantLoading}
                onClick={() => handleAssistantAction('CHECK_MISSING')}
                className="px-2.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-[#4F46E5] text-xs font-medium text-[#0F172A]"
              >
                Missing Info
              </button>
              <button
                type="button"
                disabled={assistantLoading}
                onClick={() => handleAssistantAction('HANDOVER_ADVICE')}
                className="px-2.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-[#4F46E5] text-xs font-medium text-[#0F172A]"
              >
                Handover Safety
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Ask FINDLY verification assistant"
                value={assistantQuestion}
                onChange={(e) => setAssistantQuestion(e.target.value)}
                placeholder="Ask assistant..."
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs text-[#0F172A]"
              />
              <button
                type="button"
                disabled={assistantLoading || !assistantQuestion.trim()}
                onClick={() => handleAssistantAction('GUIDE')}
                className="px-3 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 text-white text-xs font-semibold"
              >
                Ask
              </button>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">
              Verification Checklist
            </h2>
            <ul className="space-y-2 text-xs">
              {checklist.map((step) => (
                <li key={step.label} className="flex items-center gap-2">
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
                  )}
                  <span className={step.done ? 'text-[#0F172A] font-medium' : 'text-[#64748B]'}>
                    {step.label}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#0F172A]">Verification Status</h2>
              <ShieldCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            </div>
            <div className="text-xs space-y-1.5 text-[#64748B]">
              <p>
                Q&amp;A Session:{' '}
                <strong className="text-[#0F172A]">
                  {verificationSession ? verificationSession.status.replace(/_/g, ' ') : 'Not Requested'}
                </strong>
              </p>
              <p>
                Submitted Proofs:{' '}
                <strong className="text-[#0F172A] font-mono-tabular">{evidence.length}</strong>
              </p>
              {arrangement?.pickupPin && (
                <p>
                  Pickup PIN:{' '}
                  <strong className="text-emerald-700 font-mono-tabular">{arrangement.pickupPin}</strong>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setCenterTab('verify');
                setMobilePanel('workspace');
              }}
              className="w-full mt-1 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 hover:border-[#4F46E5] text-xs font-semibold text-[#0F172A]"
            >
              Open Verification Panel
            </button>
          </section>
        </aside>
      </div>

      {/* Report Inappropriate Behavior Modal */}
      <Modal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title="Report Inappropriate Behavior"
        description="Flag this Recovery Hub for immediate platform safety and administrator inspection."
      >
        <form onSubmit={handleFlagBehavior} className="space-y-4">
          <div>
            <label htmlFor="safety-reason" className="block text-xs font-medium text-[#0F172A] mb-1">
              Reason for Report *
            </label>
            <textarea
              id="safety-reason"
              required
              minLength={6}
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe suspicious payment requests, harassment, or unsafe handover behavior..."
              className="w-full px-3 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#0F172A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
            >
              Submit Safety Report
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
