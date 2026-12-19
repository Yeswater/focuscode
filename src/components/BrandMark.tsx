type BrandMarkProps = {
  size?: number;
  className?: string;
};

export function BrandMark({ size = 32, className = "" }: BrandMarkProps) {
  return (
    <span
      className={`brand-mark ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" role="img">
        <rect width="32" height="32" rx="8" fill="#0b0d0c" />
        <path
          d="M9 8.4h13.6v4.1h-9.4v3.6h7.6v4.1h-7.6v3.4H9V8.4Z"
          fill="#f7f7f4"
        />
        <path
          d="M20.8 19.5h4.1v4.1h-4.1z"
          fill="#f7f7f4"
          opacity="0.92"
        />
      </svg>
    </span>
  );
}
