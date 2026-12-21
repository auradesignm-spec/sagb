import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Clock, Trash2, Upload, X } from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { generateSafeId } from '../lib/rbac';
import {
  BUILT_IN_STICKERS,
  canUserUploadSticker,
  groupStickersByPack,
  isSafeStickerUrl,
  loadRecentStickerIds,
  recordRecentStickerId,
  STICKER_MAX_BYTES,
  STICKER_MAX_DIMENSION,
  STICKER_PACKS,
  validateStickerBuffer,
} from '../lib/stickers';
import { sanitizePlainText } from '../lib/validation';
import { invalidateCache } from '../lib/queryCache';
import { trackDelete, trackWrite } from '../lib/quotaTelemetry';
import type {
  ChatChannel,
  ChatMute,
  CustomSticker,
  MemberProfile,
  StickerItem,
  StickerPackId,
} from '../types/sagb';

interface StickerPickerProps {
  currentUser: MemberProfile | null;
  channel: ChatChannel;
  myMute: ChatMute | null;
  customStickers: CustomSticker[];
  onSelectSticker: (sticker: StickerItem) => void;
  onClose: () => void;
  onNotify: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onStickersChanged?: () => void;
}

type TabId = 'recent' | StickerPackId;

export const StickerPicker: React.FC<StickerPickerProps> = ({
  currentUser,
  channel,
  myMute,
  customStickers,
  onSelectSticker,
  onClose,
  onNotify,
  onStickersChanged,
}) => {
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentStickerIds());
  const [activeTab, setActiveTab] = useState<TabId>('sagb-brand');
  const [uploadOpen, setUploadOpen] = useState(false);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileMeta, setFileMeta] = useState<{ width: number; height: number; sizeKB: number } | null>(null);
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadPack, setUploadPack] = useState<StickerPackId>('sagb-brand');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const allStickers = useMemo<StickerItem[]>(
    () => [...BUILT_IN_STICKERS, ...customStickers],
    [customStickers]
  );

  const grouped = useMemo(() => groupStickersByPack(allStickers), [allStickers]);

  const recentStickers = useMemo(() => {
    const map = new Map<string, StickerItem>();
    for (const s of allStickers) map.set(s.id, s);
    return recentIds.map((id) => map.get(id)).filter((s): s is StickerItem => Boolean(s));
  }, [allStickers, recentIds]);

  const uploadPermission = useMemo(
    () => canUserUploadSticker({ user: currentUser, channel, mute: myMute }),
    [channel, currentUser, myMute]
  );

  const visibleStickers = activeTab === 'recent' ? recentStickers : grouped[activeTab] || [];

  const handlePickSticker = (sticker: StickerItem) => {
    const updated = recordRecentStickerId(sticker.id);
    setRecentIds(updated);
    onSelectSticker(sticker);
    onClose();
  };

  const resetUpload = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setFileMeta(null);
    setUploadLabel('');
    setUploadError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (file: File | null) => {
    setUploadError('');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setFileMeta(null);
    setSelectedFile(null);

    if (!file) return;
    if (file.size > STICKER_MAX_BYTES) {
      setUploadError(`حجم الملف يتجاوز ${Math.round(STICKER_MAX_BYTES / 1024)} KB.`);
      return;
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = validateStickerBuffer(bytes);
    if (!check.valid || !check.width || !check.height) {
      setUploadError(check.error || 'ملف الملصق غير صالح (يُقبل PNG/WebP بحد أقصى 512×512).');
      return;
    }

    setSelectedFile(file);
    setFileMeta({
      width: check.width,
      height: check.height,
      sizeKB: Math.max(1, Math.round(file.size / 1024)),
    });
    setPreviewUrl(URL.createObjectURL(file));
    if (!uploadLabel) {
      const base = file.name.replace(/\.(png|webp)$/i, '').replace(/[_-]+/g, ' ').trim();
      setUploadLabel(base.slice(0, 40) || 'ملصق مخصص');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedFile || uploading) return;
    const cleanLabel = sanitizePlainText(uploadLabel).slice(0, 60);
    if (!cleanLabel) {
      setUploadError('أدخل اسماً قصيراً للملصق.');
      return;
    }

    setUploading(true);
    setUploadError('');

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setUploadError('يلزم تسجيل الدخول مجدداً لرفع الملصقات.');
        setUploading(false);
        return;
      }

      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(selectedFile);
      });

      const res = await fetch('/api/stickers/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          channelId: channel.id,
          packId: uploadPack,
          label: cleanLabel,
          dataBase64,
        }),
      });

      const data = (await res.json()) as {
        url?: string;
        mimeType?: 'image/png' | 'image/webp';
        width?: number;
        height?: number;
        sizeBytes?: number;
        error?: string;
      };

      if (!res.ok || !data.url || !data.mimeType || !data.width || !data.height || !data.sizeBytes) {
        setUploadError(data.error || 'فشل التحقق من الملف على الخادم.');
        setUploading(false);
        return;
      }

      const stickerId = generateSafeId('stk');
      await setDoc(doc(db, 'custom_stickers', stickerId), {
        id: stickerId,
        packId: uploadPack,
        label: cleanLabel,
        url: data.url,
        mimeType: data.mimeType,
        width: data.width,
        height: data.height,
        sizeBytes: data.sizeBytes,
        uploadedBy: currentUser.uid,
        uploadedByName: currentUser.displayName,
        createdAt: serverTimestamp(),
      });
      trackWrite(1);
      invalidateCache('custom_stickers');
      onStickersChanged?.();

      setActiveTab(uploadPack);
      setUploadOpen(false);
      resetUpload();
      onNotify('تم رفع الملصق المخصص وإضافته إلى الحزمة بنجاح.');
    } catch {
      setUploadError('تعذّر رفع الملصق حالياً، يرجى المحاولة مجدداً.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteCustom = async (e: React.MouseEvent, sticker: StickerItem) => {
    e.stopPropagation();
    if (sticker.builtIn || !currentUser) return;
    if (currentUser.role !== 'admin' && sticker.uploadedBy !== currentUser.uid) return;
    try {
      await deleteDoc(doc(db, 'custom_stickers', sticker.id));
      trackDelete(1);
      invalidateCache('custom_stickers');
      onStickersChanged?.();
      onNotify('تم حذف الملصق المخصص', 'info');
    } catch {
      onNotify('تعذّر حذف الملصق', 'error');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.98 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="absolute bottom-full right-0 sm:right-6 mb-2 z-30 w-[calc(100vw-2rem)] max-w-[360px] bg-[#0F0F13] border border-white/[0.12] rounded-2xl shadow-2xl overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-white">حزم الملصقات</span>
        <div className="flex items-center gap-1.5">
          {uploadPermission.allowed && (
            <button
              type="button"
              onClick={() => {
                setUploadOpen((v) => !v);
                if (uploadOpen) resetUpload();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#630404]/15 hover:bg-[#630404]/25 border border-[#630404]/35 text-[11px] font-bold text-white cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>{uploadOpen ? 'إلغاء' : 'رفع ملصق'}</span>
            </button>
          )}
          <button
            type="button"
            aria-label="إغلاق منتقي الملصقات"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pack Tabs */}
      {!uploadOpen && (
        <div className="px-2 py-1.5 border-b border-white/[0.08] flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('recent')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'recent'
                ? 'bg-[#1A1A22] text-white border border-white/[0.12]'
                : 'text-zinc-400 hover:text-white border border-transparent'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>الأخيرة</span>
          </button>
          {STICKER_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => setActiveTab(pack.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === pack.id
                  ? 'bg-[#630404]/20 text-white border border-[#630404]/45'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              {pack.name}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      {uploadOpen ? (
        <form onSubmit={handleUploadSubmit} className="p-3.5 space-y-3">
          <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
            PNG أو WebP شفاف بحد أقصى <span className="font-mono text-zinc-200">{STICKER_MAX_DIMENSION}×{STICKER_MAX_DIMENSION}px</span> وحجم <span className="font-mono text-zinc-200">{Math.round(STICKER_MAX_BYTES / 1024)} KB</span>.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/webp"
            onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-4 px-3 rounded-xl border border-dashed border-white/[0.18] hover:border-[#630404]/60 bg-[#14141A] flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            {previewUrl ? (
              <>
                <div
                  className="w-24 h-24 rounded-lg flex items-center justify-center p-1"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #1d1d26 25%, transparent 25%), linear-gradient(-45deg, #1d1d26 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1d1d26 75%), linear-gradient(-45deg, transparent 75%, #1d1d26 75%)',
                    backgroundSize: '12px 12px',
                    backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                  }}
                >
                  <img
                    src={previewUrl}
                    alt="معاينة الملصق"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                {fileMeta && (
                  <span className="text-[11px] font-mono text-emerald-300 tabular-nums">
                    {fileMeta.width}×{fileMeta.height}px · {fileMeta.sizeKB} KB
                  </span>
                )}
              </>
            ) : (
              <>
                <Upload className="w-5 h-5 text-zinc-400" />
                <span className="text-xs font-semibold text-zinc-200">اختر ملف PNG أو WebP</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-1 gap-2">
            <input
              type="text"
              value={uploadLabel}
              onChange={(e) => setUploadLabel(e.target.value)}
              placeholder="اسم الملصق (مثال: مبروك الإطلاق)"
              maxLength={60}
              className="w-full px-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#630404]"
            />
            <select
              value={uploadPack}
              onChange={(e) => setUploadPack(e.target.value as StickerPackId)}
              className="w-full px-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-[#630404]"
            >
              {STICKER_PACKS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.nameAr}
                </option>
              ))}
            </select>
          </div>

          {uploadError && (
            <div className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              {uploadError}
            </div>
          )}

          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="w-full py-2 rounded-lg bg-[#630404] hover:bg-[#8A0B0B] disabled:opacity-45 text-xs font-bold text-white cursor-pointer"
          >
            {uploading ? 'جارٍ التحقق والرفع...' : 'حفظ وإضافة إلى الحزمة'}
          </button>
        </form>
      ) : (
        <div className="p-3 h-[268px] overflow-y-auto">
          {visibleStickers.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-xs text-zinc-400">
              <span>{activeTab === 'recent' ? 'لم ترسل أي ملصق بعد.' : 'لا توجد ملصقات في هذه الحزمة.'}</span>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {visibleStickers.map((sticker) => {
                if (!isSafeStickerUrl(sticker.url)) return null;
                const canDelete =
                  !sticker.builtIn &&
                  Boolean(currentUser) &&
                  (currentUser?.role === 'admin' || sticker.uploadedBy === currentUser?.uid);
                return (
                  <div key={sticker.id} className="relative group">
                    <button
                      type="button"
                      title={sticker.label}
                      onClick={() => handlePickSticker(sticker)}
                      className="w-full aspect-square p-1.5 rounded-xl hover:bg-white/[0.06] flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                    >
                      <img
                        src={sticker.url}
                        alt={sticker.label}
                        loading="lazy"
                        className="w-full h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] group-hover:scale-105 transition-transform"
                      />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`حذف ${sticker.label}`}
                        title="حذف الملصق"
                        onClick={(e) => void handleDeleteCustom(e, sticker)}
                        data-theme-static="dark"
                        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 absolute top-1 left-1 p-1 rounded-md bg-black/80 text-red-300 hover:text-red-200 cursor-pointer transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};
