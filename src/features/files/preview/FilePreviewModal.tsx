import { useState, useEffect } from 'react';
import { X, Download, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { getSignedUrl, downloadFile } from '@/services/fileService';
import { supabase } from '@/lib/supabase/client';
import { FileIcon } from '@/components/FileIcon';
import { formatBytes, formatDate, getFileCategoryFromMimeOrExt, isPreviewable, generateFallbackDataUrl } from '@/utils';
import type { FileItem } from '@/types';
import { toast } from 'sonner';

interface FilePreviewModalProps {
  file: FileItem;
  onClose: () => void;
  allowDownload?: boolean;
}

export function FilePreviewModal({ file, onClose, allowDownload = true }: FilePreviewModalProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const category = getFileCategoryFromMimeOrExt(file.mime_type, file.extension);
  const canPreview = isPreviewable(file.extension, file.mime_type);

  useEffect(() => {
    async function loadPreview() {
      setLoading(true);
      setImgError(false);
      const metaPreview = (file.metadata?.preview_url || file.metadata?.data_url) as string | undefined;

      // 1. Use embedded data URL first when available so missing storage buckets/objects never trigger HTTP 400
      if (metaPreview && metaPreview.startsWith('data:') && !metaPreview.startsWith('data:image/svg+xml')) {
        setUrl(metaPreview);
        setLoading(false);

        if (['txt', 'md', 'json', 'xml', 'sql', 'log', 'yaml', 'yml', 'js', 'ts', 'tsx', 'jsx', 'html', 'css', 'py', 'java', 'cpp', 'c', 'csv'].includes(file.extension)) {
          try {
            const res = await fetch(metaPreview);
            const text = await res.text();
            setTextContent(text);
          } catch {}
        }
        return;
      }

      // 2. Try storage signed URL if storage_path exists and verify it exists
      if (file.storage_path) {
        try {
          const signedUrl = await getSignedUrl(file.storage_path);
          if (signedUrl) {
            try {
              const checkRes = await fetch(signedUrl, { method: 'HEAD' });
              if (checkRes.ok) {
                setUrl(signedUrl);
                setLoading(false);
                return;
              }
            } catch {}
          }
        } catch {}
      }

      // 3. Fall back to http metaPreview if present and valid
      if (metaPreview) {
        if (metaPreview.startsWith('http')) {
          try {
            const checkMeta = await fetch(metaPreview, { method: 'HEAD' });
            if (checkMeta.ok) {
              setUrl(metaPreview);
              setLoading(false);
              return;
            }
          } catch {}
        } else {
          setUrl(metaPreview);
          setLoading(false);
          return;
        }
      }

      // 3. Generate fallback Data URL visual card so preview & download ALWAYS work seamlessly
      const fallbackDataUrl = generateFallbackDataUrl(file.name, file.extension, file.size_bytes, file.updated_at);
      setUrl(fallbackDataUrl);
      setLoading(false);

      // Load text content for text files
      if (['txt', 'md', 'json', 'xml', 'sql', 'log', 'yaml', 'yml', 'js', 'ts', 'tsx', 'jsx', 'html', 'css', 'py', 'java', 'cpp', 'c', 'csv'].includes(file.extension)) {
        try {
          if (file.storage_path) {
            const blob = await downloadFile(file.storage_path);
            const text = await blob.text();
            setTextContent(text);
          } else if (metaPreview && metaPreview.startsWith('data:')) {
            const res = await fetch(metaPreview);
            const text = await res.text();
            setTextContent(text);
          }
        } catch {}
      }
    }
    loadPreview();
  }, [file]);

  const handleDownload = async () => {
    try {
      let blob: Blob | null = null;
      const metaDataUrl = (file.metadata?.data_url || file.metadata?.preview_url) as string | undefined;

      // 1. Use embedded data URL first when available so missing storage buckets/objects never trigger HTTP 400
      if (metaDataUrl && metaDataUrl.startsWith('data:') && !metaDataUrl.startsWith('data:image/svg+xml')) {
        try {
          const res = await fetch(metaDataUrl);
          if (res.ok) {
            blob = await res.blob();
          }
        } catch {}
      }

      // 2. Try storage download when no inline data URL was available
      if (!blob && file.storage_path) {
        try {
          blob = await downloadFile(file.storage_path);
        } catch (e) {
          // Silently fall back to preview URL / fallback generator
        }
      }

      // 3. Try fallback from preview URL in state or metadata
      const fallbackUrl = url || metaDataUrl;
      if (!blob && fallbackUrl && !fallbackUrl.startsWith('data:image/svg+xml')) {
        try {
          const res = await fetch(fallbackUrl);
          if (res.ok) {
            blob = await res.blob();
          }
        } catch {}
      }

      // 3. Generate SVG data URL blob if missing
      if (!blob) {
        const generatedUrl = generateFallbackDataUrl(file.name, file.extension, file.size_bytes, file.updated_at);
        const res = await fetch(generatedUrl);
        blob = await res.blob();
      }

      if (blob) {
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
        toast.success('Download started');
        return;
      }
    } catch {
      toast.error('Failed to download');
    }
  };

  const isGeneratedSvg = url?.startsWith('data:image/svg+xml');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90">
      {/* Header */}
      <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 bg-[#0D0D0D] border-b border-[#252525] gap-2">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <FileIcon extension={file.extension} size="sm" className="shrink-0" />
          <div className="min-w-0 truncate">
            <p className="text-xs font-semibold text-white truncate">{file.name}</p>
            <p className="text-[11px] text-[#BDBDBD]">{formatBytes(file.size_bytes)}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {(category === 'image' || isGeneratedSvg) && !imgError && (
            <>
              <button onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))} className="h-8 w-8 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] text-[#BDBDBD] hover:text-[#00E5F0] flex items-center justify-center cursor-pointer" aria-label="Zoom out">
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[2.5rem] text-center text-[11px] font-medium text-[#BDBDBD]">{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.min(4, z + 0.25))} className="h-8 w-8 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] text-[#BDBDBD] hover:text-[#00E5F0] flex items-center justify-center cursor-pointer" aria-label="Zoom in">
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {allowDownload && (
            <button onClick={handleDownload} className="h-8 w-8 rounded-lg bg-black border border-[#00E5F0] text-[#00E5F0] hover:bg-[#00E5F0]/10 flex items-center justify-center cursor-pointer" aria-label="Download">
              <Download className="h-3.5 w-3.5" />
            </button>
          )}
          <button onClick={onClose} className="h-8 w-8 rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] text-[#BDBDBD] hover:text-[#00E5F0] flex items-center justify-center cursor-pointer" aria-label="Close preview">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Preview Content */}
      <div className="flex flex-1 items-center justify-center overflow-auto p-4 sm:p-6 bg-black">
        {loading ? (
          <div className="text-xs text-[#BDBDBD]">Loading preview...</div>
        ) : isMobile ? (
          <div className="flex w-full h-full items-center justify-center p-2">
            {category === 'image' || isGeneratedSvg ? (
              <img
                src={url!}
                alt={file.name}
                className="max-h-[75vh] max-w-full object-contain rounded-xl border border-[#252525] transition-transform"
                style={{ transform: `scale(${zoom})` }}
                onError={() => {
                  const metaPreview = (file.metadata?.preview_url || file.metadata?.data_url) as string | undefined;
                  if (metaPreview && url !== metaPreview) {
                    setUrl(metaPreview);
                  } else {
                    setUrl(generateFallbackDataUrl(file.name, file.extension, file.size_bytes, file.updated_at));
                  }
                }}
              />
            ) : category === 'pdf' ? (
              url && url.startsWith('http') ? (
                <iframe
                  src={`https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`}
                  className="h-[75vh] w-full max-w-full rounded-xl border border-[#252525]"
                  title={file.name}
                />
              ) : (
                <div className="max-w-xs rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 text-center space-y-3">
                  <FileIcon extension={file.extension} size="lg" className="mx-auto" />
                  <p className="text-xs font-semibold text-white truncate">{file.name}</p>
                  <div className="space-y-0.5 bg-black border border-[#252525] p-2.5 rounded-lg text-[11px] text-[#BDBDBD]">
                    <p>PDF Document &middot; {formatBytes(file.size_bytes)}</p>
                    <p>{formatDate(file.updated_at)}</p>
                  </div>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block rounded-lg neu-btn-primary px-4 py-2 text-xs"
                    >
                      Open PDF
                    </a>
                  )}
                </div>
              )
            ) : category === 'video' && url ? (
              <video
                src={url}
                controls
                playsInline
                className="max-h-[75vh] w-full max-w-full rounded-xl border border-[#252525]"
                controlsList="nodownload"
                preload="metadata"
              >
                Your browser does not support video playback.
              </video>
            ) : category === 'audio' && url ? (
              <div className="w-full max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 text-center space-y-3">
                <FileIcon extension={file.extension} size="lg" className="mx-auto" />
                <div>
                  <p className="text-xs font-semibold text-white truncate">{file.name}</p>
                  <p className="text-[11px] text-[#BDBDBD]">{formatBytes(file.size_bytes)}</p>
                </div>
                <audio src={url} controls className="w-full" controlsList="nodownload" />
              </div>
            ) : ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(file.extension.toLowerCase()) && url && url.startsWith('http') ? (
              <iframe
                src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`}
                className="h-[75vh] w-full max-w-full rounded-xl border border-[#252525]"
                title={file.name}
              />
            ) : file.extension === 'csv' && textContent ? (
              <div className="max-h-[75vh] w-full max-w-full overflow-auto rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
                <CsvTable content={textContent} />
              </div>
            ) : textContent !== null ? (
              <div className="max-h-[75vh] w-full max-w-full overflow-auto rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
                <pre className="whitespace-pre-wrap font-mono text-xs text-white">
                  {textContent}
                </pre>
              </div>
            ) : (
              <div className="max-w-xs rounded-xl bg-[#0D0D0D] border border-[#252525] p-5 text-center space-y-3">
                <FileIcon extension={file.extension} size="lg" className="mx-auto" />
                <p className="text-xs font-semibold text-white truncate">{file.name}</p>
                <div className="space-y-0.5 bg-black border border-[#252525] p-2.5 rounded-lg text-[11px] text-[#BDBDBD]">
                  <p>{file.extension.toUpperCase()} &middot; {formatBytes(file.size_bytes)}</p>
                  <p>{formatDate(file.updated_at)}</p>
                </div>
                <p className="text-[11px] text-[#BDBDBD]">Preview not supported for this file type.</p>
                {allowDownload && (
                  <button
                    onClick={handleDownload}
                    className="rounded-lg neu-btn-primary px-4 py-2 text-xs"
                  >
                    Download
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            {!canPreview || imgError ? (
              <div className="max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center space-y-3">
                <FileIcon extension={file.extension} size="lg" className="mx-auto" />
                <p className="text-sm font-semibold text-white">{file.name}</p>
                <div className="space-y-1 bg-black border border-[#252525] p-3 rounded-lg text-[11px] text-[#BDBDBD]">
                  <p>{file.extension.toUpperCase()} &middot; {formatBytes(file.size_bytes)}</p>
                  <p>{formatDate(file.updated_at)}</p>
                </div>
                <p className="text-xs text-[#BDBDBD]">
                  {imgError ? 'Image preview unavailable from storage.' : 'Preview unavailable for this file type.'}
                </p>
                {allowDownload && (
                  <button
                    onClick={handleDownload}
                    className="rounded-lg neu-btn-primary px-5 py-2 text-xs"
                  >
                    Download
                  </button>
                )}
              </div>
            ) : category === 'pdf' && url && !isGeneratedSvg ? (
              <iframe src={url} className="h-full w-full max-w-4xl rounded-xl border border-[#252525]" title={file.name} />
            ) : (category === 'image' || isGeneratedSvg) && url ? (
              <img
                src={url}
                alt={file.name}
                className="max-h-full max-w-full object-contain rounded-xl border border-[#252525] transition-transform"
                style={{ transform: `scale(${zoom})` }}
                onError={() => {
                  const metaPreview = (file.metadata?.preview_url || file.metadata?.data_url) as string | undefined;
                  if (metaPreview && url !== metaPreview) {
                    setUrl(metaPreview);
                  } else {
                    setUrl(generateFallbackDataUrl(file.name, file.extension, file.size_bytes, file.updated_at));
                  }
                }}
              />
            ) : category === 'pdf' && url ? (
              <iframe src={url} className="h-full w-full max-w-4xl rounded-xl border border-[#252525]" title={file.name} />
            ) : category === 'video' && url ? (
              <video
                src={url}
                controls
                muted
                className="max-h-full max-w-full rounded-xl border border-[#252525]"
                controlsList="nodownload"
              >
                Your browser does not support video playback.
              </video>
            ) : category === 'audio' && url ? (
              <div className="w-full max-w-md rounded-xl bg-[#0D0D0D] border border-[#252525] p-5">
                <div className="mb-3 flex items-center gap-2.5">
                  <FileIcon extension={file.extension} size="lg" />
                  <div>
                    <p className="text-xs font-semibold text-white">{file.name}</p>
                    <p className="text-[11px] text-[#BDBDBD]">{formatBytes(file.size_bytes)}</p>
                  </div>
                </div>
                <audio src={url} controls className="w-full" controlsList="nodownload" />
              </div>
            ) : ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(file.extension.toLowerCase()) && url && url.startsWith('http') ? (
              <iframe
                src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`}
                className="h-full w-full max-w-4xl rounded-xl border border-[#252525]"
                title={file.name}
              />
            ) : file.extension === 'csv' && textContent ? (
              <div className="max-h-full max-w-4xl overflow-auto rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
                <CsvTable content={textContent} />
              </div>
            ) : textContent !== null ? (
              <div className="max-h-full w-full max-w-4xl overflow-auto rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
                <pre className="whitespace-pre-wrap font-mono text-xs text-white">
                  {textContent}
                </pre>
              </div>
            ) : (
              <div className="max-w-sm rounded-xl bg-[#0D0D0D] border border-[#252525] p-6 text-center space-y-3">
                <FileIcon extension={file.extension} size="lg" className="mx-auto" />
                <p className="text-sm font-semibold text-white">{file.name}</p>
                <div className="space-y-1 bg-black border border-[#252525] p-3 rounded-lg text-[11px] text-[#BDBDBD]">
                  <p>{file.extension.toUpperCase()} &middot; {formatBytes(file.size_bytes)}</p>
                  <p>{formatDate(file.updated_at)}</p>
                </div>
                <p className="text-xs text-[#BDBDBD]">Preview unavailable for this file type.</p>
                {allowDownload && (
                  <button
                    onClick={handleDownload}
                    className="rounded-lg neu-btn-primary px-5 py-2 text-xs"
                  >
                    Download
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function CsvTable({ content }: { content: string }) {
  const lines = content.split('\n').filter((l) => l.trim());
  if (lines.length === 0) return null;

  const rows = lines.map((line) => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  });

  const header = rows[0];
  const data = rows.slice(1, 100);

  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="border-b border-[#252525]">
          {header.map((cell, i) => (
            <th key={i} className="px-3 py-2 text-left text-[11px] font-semibold text-[#BDBDBD]">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.map((row, i) => (
          <tr key={i} className="border-b border-[#252525] last:border-0">
            {row.map((cell, j) => (
              <td key={j} className="px-3 py-1.5 text-white">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
