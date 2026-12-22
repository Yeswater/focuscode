import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "home"
  | "practice"
  | "mock"
  | "patterns"
  | "library"
  | "hot200"
  | "leetcode"
  | "nowcoder"
  | "clock"
  | "arrow"
  | "check"
  | "spark"
  | "flame"
  | "target"
  | "book"
  | "play"
  | "pause"
  | "reset"
  | "chevron"
  | "search"
  | "external"
  | "copy"
  | "shield"
  | "code"
  | "note"
  | "close"
  | "plus"
  | "calendar"
  | "panel"
  | "folder"
  | "edit"
  | "eye"
  | "pin"
  | "send"
  | "maximize"
  | "minimize"
  | "keyboard"
  | "settings"
  | "user"
  | "database"
  | "trash";

type IconProps = SVGProps<SVGSVGElement> & {
  name: IconName;
  size?: number;
};

export function Icon({ name, size = 18, ...props }: IconProps) {
  const paths: Record<IconName, ReactNode> = {
    home: (
      <>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5.5 9.5V21h13V9.5M9.5 21v-6h5v6" />
      </>
    ),
    practice: (
      <>
        <path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14" />
      </>
    ),
    mock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3.5 2" />
      </>
    ),
    patterns: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
        <path d="M4 18v2.5h16V18M8 8h8M8 12h6" />
      </>
    ),
    library: (
      <>
        <rect x="3" y="4" width="7" height="7" rx="1.5" />
        <rect x="14" y="4" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <path d="M14 17.5h7M17.5 14v7" />
      </>
    ),
    hot200: (
      <>
        <path d="M5 4h14v16H5z" />
        <path d="M8 8h8M8 12h8M8 16h4" />
        <path d="m16 3 2 2-2 2" />
      </>
    ),
    leetcode: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="m9.5 9-2.5 3 2.5 3M12.5 15h5" />
      </>
    ),
    nowcoder: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M8.5 16V8l7 8V8" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3.5 2" />
      </>
    ),
    arrow: <path d="M5 12h14M14 7l5 5-5 5" />,
    check: <path d="m5 12.5 4.2 4L19 7" />,
    spark: (
      <>
        <path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z" />
        <path d="m18 15 .8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z" />
      </>
    ),
    flame: <path d="M13 3c.6 4-3 5.1-3 8.6 0 1.2.7 2 1.7 2.4-.3-2.3 1.1-3.7 2.4-4.6 3 2 5 4.1 5 7.2A7.1 7.1 0 0 1 12 22c-4 0-7-2.9-7-6.7 0-4.1 3.2-6.2 5.2-9.1C11.3 4.7 12 3.9 13 3Z" />,
    target: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
        <path d="M4 20.5V21h16M8 8h8M8 12h6" />
      </>
    ),
    play: <path d="m8 5 11 7-11 7z" />,
    pause: <path d="M8 5v14M16 5v14" />,
    reset: (
      <>
        <path d="M4 9a8 8 0 1 1 1.3 9" />
        <path d="M4 4v5h5" />
      </>
    ),
    chevron: <path d="m8 10 4 4 4-4" />,
    search: (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </>
    ),
    external: (
      <>
        <path d="M14 4h6v6M20 4l-9 9" />
        <path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" />
      </>
    ),
    copy: (
      <>
        <rect x="8" y="8" width="11" height="12" rx="2" />
        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 4.5 6v5.5c0 4.5 3 7.8 7.5 9.5 4.5-1.7 7.5-5 7.5-9.5V6z" />
        <path d="m8.5 12 2.3 2.3 4.7-5" />
      </>
    ),
    code: <path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14" />,
    note: (
      <>
        <path d="M5 3h11l3 3v15H5z" />
        <path d="M15 3v4h4M8 11h8M8 15h6" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    plus: <path d="M12 5v14M5 12h14" />,
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 10h18" />
      </>
    ),
    panel: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M9 4v16" />
      </>
    ),
    folder: (
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    ),
    edit: (
      <>
        <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17z" />
        <path d="m14 7 3 3" />
      </>
    ),
    eye: (
      <>
        <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="2.6" />
      </>
    ),
    pin: (
      <>
        <path d="M9 3h6l-1 5 3 3H7l3-3z" />
        <path d="M12 11v10" />
      </>
    ),
    send: <path d="M12 19V5M6 11l6-6 6 6" />,
    maximize: (
      <>
        <path d="M8 3H3v5M3 3l6 6M16 3h5v5M21 3l-6 6" />
        <path d="M8 21H3v-5M3 21l6-6M16 21h5v-5M21 21l-6-6" />
      </>
    ),
    minimize: (
      <>
        <path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" />
      </>
    ),
    keyboard: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M7 9h.01M11 9h.01M15 9h.01M19 9h-1M7 13h.01M11 13h.01M15 13h.01M19 13h-1M8 17h8" />
      </>
    ),
    settings: (
      <>
        <path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
      </>
    ),
    database: (
      <>
        <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
        <path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
        <path d="M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
      </>
    ),
    trash: (
      <>
        <path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14" />
        <path d="M10 11v6M14 11v6" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
