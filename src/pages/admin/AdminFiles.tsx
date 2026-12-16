import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminFiles, deleteAdminFile, type AdminFileItem } from '@/services/adminService';
import { formatBytes, formatDate } from '@/utils';
import { FileIcon } from '@/components/FileIcon';
import { FileText, HardDrive, Trash2, Eye, X, Loader2, Info } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { toast } from 'sonner';

export default function AdminFiles() {
  const queryClient = useQueryClient();
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [viewingFileDetails, setViewingFileDetails] = useState<AdminFileItem | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['adminFiles'],
    queryFn: getAdminFiles,
  });

  const handleDelete = async () => {
    if (!deletingFileId) return;
    try {
      await deleteAdminFile(deletingFileId);
      queryClient.invalidateQueries({ queryKey: ['adminFiles'] });
      queryClient.invalidateQueries({ queryKey: ['adminOverviewStats'] });
      setDeletingFileId(null);
      toast.success('File deleted from system');
    } catch {
      toast.error('Failed to delete file');
    }
  };

  return (
    <div className="p-3 md:p-6 space-y-4">
      <h1 className="text-base font-semibold text-white">System File Management</h1>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-[#BDBDBD]">
          <Loader2 className="h-5 w-5 animate-spin text-[#00E5F0] mr-2" />
          Loading system files...
        </div>
      ) : data ? (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Total Files</span>
              <p className="text-base font-semibold text-white mt-0.5">{data.totalFiles}</p>
            </div>

            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">File Storage</span>
              <p className="text-base font-semibold text-[#00E5F0] mt-0.5">{formatBytes(data.totalStorage)}</p>
            </div>

            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Extensions</span>
              <p className="text-base font-semibold text-white mt-0.5">{data.typeDistribution.length}</p>
            </div>

            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#BDBDBD]">Recent Uploads</span>
              <p className="text-base font-semibold text-white mt-0.5">{data.recentUploads.length}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
              <h2 className="text-sm font-semibold text-white">File Type Distribution</h2>
              <div className="space-y-2.5">
                {data.typeDistribution.slice(0, 7).map(({ extension, count }) => {
                  const percent = Math.round((count / Math.max(1, data.totalFiles)) * 100);

                  return (
                    <div key={extension} className="flex items-center gap-2.5 text-xs">
                      <FileIcon extension={extension} size="sm" />
                      <span className="w-14 font-mono text-white">.{extension}</span>
                      <div className="flex-1 h-1.5 neu-progress-track">
                        <div className="h-full neu-progress-bar" style={{ width: `${percent}%` }} />
                      </div>
                      <span className="w-14 text-right text-[11px] text-[#BDBDBD]">{count} ({percent}%)</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4 space-y-3">
              <h2 className="text-sm font-semibold text-white">Largest Files</h2>
              <div className="space-y-2 text-xs">
                {data.largestFiles.slice(0, 6).map((f) => (
                  <div key={f.id} className="flex items-center justify-between rounded-lg bg-black border border-[#252525] px-3 py-2">
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <FileIcon extension={f.extension} size="sm" />
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{f.name}</p>
                        <p className="text-[11px] text-[#BDBDBD]">Owner: {f.owner_name}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold text-[#00E5F0]">{formatBytes(f.size_bytes)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="neu-table-container">
            <div className="px-4 py-3 border-b border-[#252525]">
              <h2 className="text-sm font-semibold text-white">All System Files</h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs neu-table">
                <thead>
                  <tr>
                    <th className="px-3.5 py-2.5 uppercase tracking-wider">Filename</th>
                    <th className="px-3.5 py-2.5 uppercase tracking-wider">Owner</th>
                    <th className="px-3.5 py-2.5 uppercase tracking-wider">Type</th>
                    <th className="px-3.5 py-2.5 uppercase tracking-wider">Size</th>
                    <th className="px-3.5 py-2.5 uppercase tracking-wider">Created</th>
                    <th className="px-3.5 py-2.5 uppercase tracking-wider">Status</th>
                    <th className="px-3.5 py-2.5 text-right uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.files.map((f) => (
                    <tr key={f.id}>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileIcon extension={f.extension} size="sm" />
                          <span className="font-medium text-white truncate max-w-xs">{f.name}</span>
                        </div>
                      </td>

                      <td className="px-3.5 py-2.5 text-[#BDBDBD]">{f.owner_name}</td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] uppercase text-[#BDBDBD]">{f.extension || 'file'}</td>
                      <td className="px-3.5 py-2.5 font-medium text-white">{formatBytes(f.size_bytes)}</td>
                      <td className="px-3.5 py-2.5 text-[#BDBDBD] whitespace-nowrap">{formatDate(f.created_at)}</td>

                      <td className="px-3.5 py-2.5">
                        {f.deleted_at ? (
                          <span className="rounded-full bg-red-500/10 border border-red-500/30 px-2 py-0.5 text-[10px] font-medium text-red-400">
                            Deleted
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#00E5F0]/10 border border-[#00E5F0]/30 px-2 py-0.5 text-[10px] font-medium text-[#00E5F0]">
                            Active
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewingFileDetails(f)}
                            className="h-7 w-7 flex items-center justify-center rounded-lg bg-black border border-[#252525] hover:border-[#00E5F0] text-[#BDBDBD] hover:text-[#00E5F0] cursor-pointer"
                            title="View File Metadata"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          {!f.deleted_at && (
                            <button
                              onClick={() => setDeletingFileId(f.id)}
                              className="h-7 w-7 flex items-center justify-center rounded-lg bg-black border border-[#252525] hover:border-red-500/60 text-red-400 cursor-pointer"
                              title="Delete File"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      {viewingFileDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75" onClick={() => setViewingFileDetails(null)} />
          <div className="relative w-full max-w-md rounded-xl neu-modal p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-[#252525] pb-2.5">
              <h3 className="text-sm font-semibold text-white">File Metadata</h3>
              <button onClick={() => setViewingFileDetails(null)} className="h-7 w-7 flex items-center justify-center rounded-lg bg-black border border-[#252525] text-[#BDBDBD] hover:border-[#00E5F0] hover:text-[#00E5F0] cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">File ID</span><span className="font-mono text-[11px] text-white">{viewingFileDetails.id}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Filename</span><span className="font-medium text-white">{viewingFileDetails.name}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Original Name</span><span className="font-medium text-white">{viewingFileDetails.original_name}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">MIME Type</span><span className="font-mono text-[11px] text-white">{viewingFileDetails.mime_type}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Size</span><span className="font-medium text-white">{formatBytes(viewingFileDetails.size_bytes)}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Owner</span><span className="font-medium text-white">{viewingFileDetails.owner_name}</span></div>
              <div className="flex justify-between bg-black border border-[#252525] p-2.5 rounded-lg"><span className="text-[#BDBDBD]">Created Date</span><span className="font-medium text-white">{formatDate(viewingFileDetails.created_at)}</span></div>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#252525]">
              <button onClick={() => setViewingFileDetails(null)} className="rounded-lg neu-btn px-4 py-1.5 text-xs font-medium">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingFileId}
        onClose={() => setDeletingFileId(null)}
        onConfirm={handleDelete}
        title="Delete file from system?"
        description="This action will mark the file as deleted in the administration index."
        confirmLabel="Delete file"
      />
    </div>
  );
}
