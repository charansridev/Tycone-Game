interface PlayerBadgeProps {
  name: string;
  color: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  ringColor?: string;
  className?: string;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'T';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function PlayerBadge({ name, color, size = 'md', className = '' }: PlayerBadgeProps) {
  const sizeClasses = {
    xs: 'h-5 w-5 text-[9px]',
    sm: 'h-7 w-7 text-[11px]',
    md: 'h-9 w-9 text-xs',
    lg: 'h-14 w-14 text-lg',
  }[size];

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-black tracking-tight text-white shadow-sm ${sizeClasses} ${className}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  );
}
