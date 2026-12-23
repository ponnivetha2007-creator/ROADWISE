interface BrandLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md';
}

export function BrandLogo({ variant = 'light', size = 'md' }: BrandLogoProps) {
  const box = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-8 w-8 rounded-lg';
  const text = size === 'sm' ? 'text-sm' : 'text-[17px]';
  const color = variant === 'dark' ? 'text-white' : 'text-slate-950';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span
        className={`${box} inline-flex items-center justify-center bg-gradient-to-br from-blue-600 to-blue-800 shadow-sm ring-1 ring-inset ring-white/15`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-white" fill="none">
          <path
            d="M12 2.75L5 5.6V11.2C5 15.85 7.98 20.08 12 21.45C16.02 20.08 19 15.85 19 11.2V5.6L12 2.75Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M9.75 15.5L12 8.25L14.25 15.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 12.75V15.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className={`${text} font-bold tracking-tight ${color}`}>SafeRoute TN</span>
    </span>
  );
}
