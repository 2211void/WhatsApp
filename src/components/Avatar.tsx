import React from 'react';
import { Bookmark, Users } from 'lucide-react';
import { getInitials } from '../lib/format';

interface AvatarProps {
  name: string;
  color?: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  kind?: 'dm' | 'group' | 'self';
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

const ICON_SIZES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-5 w-5',
  xl: 'h-8 w-8',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  color = '#008069',
  src,
  size = 'md',
  kind = 'dm',
  online = false,
  className = '',
}) => {
  const sizeClass = SIZE_CLASSES[size];
  const iconSize = ICON_SIZES[size];

  return (
    <div className={`relative inline-flex shrink-0 select-none ${className}`}>
      {src ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          className={`${sizeClass} rounded-full object-cover bg-[#E5E3DD] dark:bg-[#2A3942]`}
        />
      ) : (
        <div
          style={{ backgroundColor: kind === 'self' ? '#008069' : color }}
          className={`${sizeClass} flex items-center justify-center rounded-full font-semibold tracking-tight text-white`}
          aria-label={name}
        >
          {kind === 'self' ? (
            <Bookmark className={iconSize} strokeWidth={2} />
          ) : kind === 'group' ? (
            <Users className={iconSize} strokeWidth={2} />
          ) : (
            getInitials(name)
          )}
        </div>
      )}
      {online && (
        <span
          title="Online now"
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#00A884] dark:border-[#111B21]"
        />
      )}
    </div>
  );
};
