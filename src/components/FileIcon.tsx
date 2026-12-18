import {
  FileText,
  Image,
  Video,
  Music,
  FileSpreadsheet,
  Presentation,
  FileArchive,
  FileCode,
  File,
  FileType,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getFileCategory } from '@/utils';
import type { FileCategory } from '@/types';

const categoryIcons: Record<FileCategory, typeof File> = {
  image: Image,
  video: Video,
  audio: Music,
  document: FileText,
  pdf: FileType,
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  archive: FileArchive,
  code: FileCode,
  other: File,
};

const categoryColors: Record<FileCategory, string> = {
  image: 'text-[var(--color-primary)] neu-circle',
  video: 'text-[var(--color-primary)] neu-circle',
  audio: 'text-[var(--color-primary)] neu-circle',
  document: 'text-[var(--color-primary)] neu-circle',
  pdf: 'text-[#FF4D4F] neu-circle',
  spreadsheet: 'text-[#00E676] neu-circle',
  presentation: 'text-[#FFB020] neu-circle',
  archive: 'text-[#BDBDBD] neu-circle',
  code: 'text-[var(--color-primary)] neu-circle',
  other: 'text-[#BDBDBD] neu-circle',
};

interface FileIconProps {
  extension: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function FileIcon({ extension, size = 'md', className }: FileIconProps) {
  const category = getFileCategory(extension);
  const Icon = categoryIcons[category];
  const colorClass = categoryColors[category];

  const sizeClasses = {
    sm: 'h-7 w-7 rounded-lg',
    md: 'h-9 w-9 rounded-lg',
    lg: 'h-12 w-12 rounded-xl',
  };

  const iconSizes = {
    sm: 'h-3.5 w-3.5',
    md: 'h-4 w-4',
    lg: 'h-6 w-6',
  };

  return (
    <div className={cn('flex items-center justify-center shrink-0', sizeClasses[size], colorClass, className)}>
      <Icon className={iconSizes[size]} />
    </div>
  );
}
