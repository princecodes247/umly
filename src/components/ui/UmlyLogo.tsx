interface UmlyLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showMark?: boolean
  showWordmark?: boolean
  hideWordmarkOnMobile?: boolean
  className?: string
}

const SIZE_MAP = {
  sm: {
    icon: 16,
    text: 'text-[16px]',
    gap: 'gap-1.5',
  },
  md: {
    icon: 18,
    text: 'text-[18px]',
    gap: 'gap-1.5',
  },
  lg: {
    icon: 22,
    text: 'text-[22px]',
    gap: 'gap-2',
  },
} as const

export function UmlyLogo({
  size = 'md',
  showMark = true,
  showWordmark = true,
  hideWordmarkOnMobile = false,
  className = '',
}: UmlyLogoProps) {
  const s = SIZE_MAP[size]

  return (
    <span
      className={`inline-flex items-center ${s.gap} select-none ${className}`}
    >
      {showMark && (
        <svg
          width={s.icon}
          height={s.icon}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect
            x="3"
            y="4"
            width="8"
            height="7"
            rx="2"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <rect
            x="13"
            y="13"
            width="8"
            height="7"
            rx="2"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <path
            d="M11 7.5H15.5C16.33 7.5 17 8.17 17 9V13"
            stroke="var(--primary-btn, #0284c7)"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle
            cx="11"
            cy="7.5"
            r="1.4"
            fill="var(--primary-btn, #0284c7)"
          />
        </svg>
      )}
      {showWordmark && (
        <span
          className={`${s.text} font-extrabold tracking-[-0.03em] leading-none ${
            hideWordmarkOnMobile ? 'hidden sm:inline' : ''
          }`}
        >
          umly
        </span>
      )}
    </span>
  )
}

