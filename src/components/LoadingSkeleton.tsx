import { cn } from '@/lib/utils';

interface SkeletonProps {
  className?: string;
}

function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-[#1A1A1A] border border-[#252525]', className)}
    />
  );
}

export function FileCardSkeleton() {
  return (
    <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-3">
      <Skeleton className="mb-2.5 h-24 w-full rounded-lg" />
      <Skeleton className="mb-1.5 h-3.5 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

export function FileListSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3 bg-[#0D0D0D] border border-[#252525] rounded-xl">
      <Skeleton className="h-8 w-8 rounded-lg" />
      <div className="flex-1">
        <Skeleton className="mb-1.5 h-3.5 w-44" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-3 w-14" />
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-xl bg-[#0D0D0D] border border-[#252525] p-4">
      <Skeleton className="mb-2 h-3.5 w-20" />
      <Skeleton className="h-6 w-28" />
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4">
      <div className="flex items-center gap-3">
        <Skeleton className="h-14 w-14 rounded-full" />
        <div className="flex-1">
          <Skeleton className="mb-1.5 h-4 w-28" />
          <Skeleton className="h-3.5 w-40" />
        </div>
      </div>
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-10 w-full rounded-lg" />
    </div>
  );
}

export { Skeleton };
