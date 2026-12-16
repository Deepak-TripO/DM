import { useState, useEffect } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRecentItems, subscribeToFilesChange, type UnifiedRecentItem } from '@/services/fileService';
import { subscribeToFinanceChange } from '@/services/financeService';
import { Header } from '@/components/Header';
import { EmptyState } from '@/components/EmptyState';
import { FileCardSkeleton } from '@/components/LoadingSkeleton';
import { FileIcon } from '@/components/FileIcon';
import { FilePreviewModal } from '@/features/files/preview/FilePreviewModal';
import { Clock, DollarSign } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppLayout } from '@/layouts/AppLayout';
import type { FileItem } from '@/types';

export default function RecentPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sidebarOpen, toggleSidebar } = useAppLayout();
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);

  const { data: recentItems = [], isLoading } = useQuery({
    queryKey: ['recentItems', user?.id],
    queryFn: () => getRecentItems(user!.id),
    enabled: !!user,
  });

  useEffect(() => {
    const unsubFiles = subscribeToFilesChange(() => {
      queryClient.invalidateQueries({ queryKey: ['recentItems'] });
    });
    const unsubFinance = subscribeToFinanceChange(() => {
      queryClient.invalidateQueries({ queryKey: ['recentItems'] });
    });
    return () => {
      unsubFiles();
      unsubFinance();
    };
  }, [queryClient]);

  const handleItemClick = (item: UnifiedRecentItem) => {
    if (item.itemType === 'finance') {
      navigate('/');
    } else if (item.file) {
      setSelectedFile(item.file);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-black">
      <Header title="Recent" onLogoClick={toggleSidebar} sidebarOpen={sidebarOpen} />
      <div className="p-3 md:p-5">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <FileCardSkeleton key={i} />
            ))}
          </div>
        ) : recentItems.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="No recent activity"
            description="Items you create or modify will appear here."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {recentItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleItemClick(item)}
                className="group relative rounded-xl bg-[#0D0D0D] border border-[#252525] hover:border-[#00E5F0] p-3 text-left transition-colors focus:outline-none cursor-pointer"
              >
                <div className="mb-2 flex h-24 items-center justify-center rounded-lg bg-black border border-[#252525]">
                  {item.itemType === 'finance' ? (
                    <DollarSign className="h-7 w-7 text-[#00E5F0]" />
                  ) : (
                    <FileIcon extension={item.extension || ''} size="lg" />
                  )}
                </div>
                <p className="truncate text-xs font-medium text-white">
                  {item.name}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#BDBDBD]">
                  {item.subtitle}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedFile && (
        <FilePreviewModal
          file={selectedFile}
          onClose={() => setSelectedFile(null)}
        />
      )}
    </div>
  );
}
