export function SnapCordLogo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="16" fill="#111318" />
      <path
        d="M16 25V19C16 17.3431 17.3431 16 19 16H25"
        stroke="#F59E0B"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M39 16H45C46.6569 16 48 17.3431 48 19V25"
        stroke="#F8FAFC"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M48 39V45C48 46.6569 46.6569 48 45 48H39"
        stroke="#F59E0B"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M25 48H19C17.3431 48 16 46.6569 16 45V39"
        stroke="#F8FAFC"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="7.5" stroke="#F59E0B" strokeWidth="3.5" />
      <circle cx="32" cy="32" r="2.5" fill="#F8FAFC" />
    </svg>
  );
}
