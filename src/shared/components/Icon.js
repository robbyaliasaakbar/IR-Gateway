"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

const HAS_BOX_SIZE_RE = /(?:^|\s)(?:[a-z0-9-]+:)*(?:size-|w-|h-)\S+/;
const HAS_TEXT_SIZE_RE = /(?:^|\s)(?:[a-z0-9-]+:)*text-(?:xs|sm|base|lg|xl|[2-9]xl|\[\d)/;
const HAS_DISPLAY_RE = /(?:^|\s)(?:[a-z0-9-]+:)*(?:hidden|block|inline|inline-block|inline-flex|flex|grid)(?=\s|$)/;

const ICON_PATHS = {
  // === Navigation & Shell ===
  api: (
    <>
      <path d="M8 7H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h3" />
      <path d="M16 7h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-3" />
      <path d="M8 12h8" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  dns: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="1.75" />
      <rect x="3" y="14" width="18" height="6" rx="1.75" />
      <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
      <circle cx="7" cy="17" r="1" fill="currentColor" stroke="none" />
      <path d="M11 7h6M11 17h6" />
    </>
  ),
  layers: (
    <>
      <polygon points="12 3 3 8 12 13 21 8 12 3" />
      <polyline points="3 12.5 12 17.5 21 12.5" />
      <polyline points="3 17 12 22 21 17" />
    </>
  ),
  bar_chart: (
    <>
      <path d="M4 20h16" />
      <rect x="6" y="11" width="3" height="6" rx="0.75" />
      <rect x="10.5" y="6" width="3" height="11" rx="0.75" />
      <rect x="15" y="9" width="3" height="8" rx="0.75" />
    </>
  ),
  data_usage: (
    <>
      <path d="M12 3a9 9 0 1 0 9 9" />
      <path d="M12 3a9 9 0 0 1 8.5 6" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  savings: (
    <>
      <path d="M19 10c0-3.3-3.1-6-7-6S5 6.7 5 10c0 2.5 1.5 4.6 3.5 5.6V19a1 1 0 0 0 1 1h2v-2h2v2h2a1 1 0 0 0 1-1v-2.7c1.4-.9 2.5-2.3 2.5-4.3h1.5v-2H19Z" />
      <path d="M10 8.5h4" />
      <circle cx="15.5" cy="9" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <polyline points="7.5 9.5 10.5 12 7.5 14.5" />
      <path d="M12.5 14.5h4" />
    </>
  ),
  lan: (
    <>
      <rect x="9" y="3" width="6" height="5" rx="1" />
      <rect x="3" y="16" width="6" height="5" rx="1" />
      <rect x="15" y="16" width="6" height="5" rx="1" />
      <path d="M12 8v4M6 16v-4h12v4" />
    </>
  ),
  extension: (
    <>
      <path d="M10 4h4v2a2 2 0 1 0 4 0h1a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 1 0-4 0v2H5a1 1 0 0 1-1-1v-4h2a2 2 0 1 0 0-4H4V7a1 1 0 0 1 1-1h5V4Z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </>
  ),
  translate: (
    <>
      <path d="M4 6h9M8.5 4v2M11.5 6c-.5 3.5-2.8 6.5-6 8" />
      <path d="M6.5 9.5c1.1 1.6 2.8 3 4.8 4" />
      <path d="M13 19l3.5-9L20 19M14.2 16.2h4.6" />
    </>
  ),
  perm_media: (
    <>
      <rect x="3" y="6" width="14" height="12" rx="2" />
      <path d="M7 20h12a2 2 0 0 0 2-2V9" />
      <circle cx="8" cy="10.5" r="1.2" />
      <path d="M4 16l4-3.5 3.5 3 2.5-2 3 2.5" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  monitoring: (
    <>
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <polyline points="6.5 13 9.5 10 12.5 12 17.5 7.5" />
      <path d="M8 21h8" />
    </>
  ),
  grid_view: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.25" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.25" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.25" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.25" />
    </>
  ),
  apps: (
    <>
      <rect x="4" y="4" width="4" height="4" rx="0.8" />
      <rect x="10" y="4" width="4" height="4" rx="0.8" />
      <rect x="16" y="4" width="4" height="4" rx="0.8" />
      <rect x="4" y="10" width="4" height="4" rx="0.8" />
      <rect x="10" y="10" width="4" height="4" rx="0.8" />
      <rect x="16" y="10" width="4" height="4" rx="0.8" />
      <rect x="4" y="16" width="4" height="4" rx="0.8" />
      <rect x="10" y="16" width="4" height="4" rx="0.8" />
      <rect x="16" y="16" width="4" height="4" rx="0.8" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="8" height="10" rx="1.5" />
      <rect x="13" y="3" width="8" height="6" rx="1.5" />
      <rect x="13" y="11" width="8" height="10" rx="1.5" />
      <rect x="3" y="15" width="8" height="6" rx="1.5" />
    </>
  ),
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  chevron_left: <polyline points="15 6 9 12 15 18" />,
  chevron_right: <polyline points="9 6 15 12 9 18" />,
  expand_more: <polyline points="6 9 12 15 18 9" />,
  expand_less: <polyline points="6 15 12 9 18 15" />,
  keyboard_arrow_down: <polyline points="6 9 12 15 18 9" />,
  keyboard_arrow_up: <polyline points="6 15 12 9 18 15" />,
  arrow_back: (
    <>
      <path d="M19 12H5" />
      <polyline points="11 6 5 12 11 18" />
    </>
  ),
  arrow_forward: (
    <>
      <path d="M5 12h14" />
      <polyline points="13 6 19 12 13 18" />
    </>
  ),
  arrow_upward: (
    <>
      <path d="M12 19V5" />
      <polyline points="6 11 12 5 18 11" />
    </>
  ),
  arrow_downward: (
    <>
      <path d="M12 5v14" />
      <polyline points="6 13 12 19 18 13" />
    </>
  ),
  open_in_new: (
    <>
      <path d="M14 4h6v6" />
      <path d="M10 14L20 4" />
      <path d="M19 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
    </>
  ),

  // === Actions & Controls ===
  add: <path d="M12 5v14M5 12h14" />,
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
  edit_note: (
    <>
      <path d="M4 6h11M4 10h11M4 14h6" />
      <path d="M14 19l5.5-5.5a1.5 1.5 0 0 1 2.1 2.1L16 21l-2.5.5Z" />
    </>
  ),
  delete: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" />
      <path d="M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  save: (
    <>
      <path d="M5 4h11l4 4v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V5.5A1.5 1.5 0 0 1 5 4Z" />
      <path d="M8 4v5h7V4" />
      <rect x="8" y="13" width="8" height="7" rx="0.5" />
    </>
  ),
  content_copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="1.75" />
      <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5V4.5A1.5 1.5 0 0 1 4 3h9a1.5 1.5 0 0 1 1.5 1.5V6" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="1.75" />
      <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5V4.5A1.5 1.5 0 0 1 4 3h9a1.5 1.5 0 0 1 1.5 1.5V6" />
    </>
  ),
  check: <polyline points="5 12.5 9.5 17 19 7.5" />,
  check_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polyline points="8.5 12.2 11 14.7 15.8 9.8" />
    </>
  ),
  radio_button_unchecked: <circle cx="12" cy="12" r="9" />,
  cancel: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  block: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.7 5.7l12.6 12.6" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.6L4 8.5" />
      <polyline points="4 4.5 4 8.5 8 8.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.6L20 15.5" />
      <polyline points="20 19.5 20 15.5 16 15.5" />
    </>
  ),
  sync: (
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.6L4 8.5" />
      <polyline points="4 4.5 4 8.5 8 8.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.6L20 15.5" />
      <polyline points="20 19.5 20 15.5 16 15.5" />
    </>
  ),
  sync_alt: (
    <>
      <path d="M4 8h15" />
      <polyline points="15 4 19 8 15 12" />
      <path d="M20 16H5" />
      <polyline points="9 12 5 16 9 20" />
    </>
  ),
  restart_alt: (
    <>
      <path d="M12 4a8 8 0 1 1-7.4 5" />
      <polyline points="4 4 4.5 9 9.5 8.5" />
    </>
  ),
  restore: (
    <>
      <path d="M12 4a8 8 0 1 1-7.4 5" />
      <polyline points="4 4 4.5 9 9.5 8.5" />
      <polyline points="12 8.5 12 12.5 14.5 14" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  search_off: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
      <path d="M8.5 8.5l5 5" />
    </>
  ),
  manage_search: (
    <>
      <path d="M4 6h8M4 11h5M4 16h5" />
      <circle cx="15" cy="14" r="3.5" />
      <path d="M17.5 16.5l3 3" />
    </>
  ),
  saved_search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
      <polyline points="8.5 11.2 10.2 12.8 13.5 9.5" />
    </>
  ),
  filter_alt_off: (
    <>
      <path d="M4 5h16l-5.5 6.5v5.5l-5 2v-7.5L4 5Z" />
      <path d="M4 4l16 16" />
    </>
  ),
  tune: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="8.5" cy="7" r="2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="17" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  checklist: (
    <>
      <polyline points="4 7.5 5.8 9.2 9 6" />
      <path d="M12 7.5h8" />
      <polyline points="4 13.5 5.8 15.2 9 12" />
      <path d="M12 13.5h8" />
      <path d="M4 19h16" />
    </>
  ),
  playlist_add: (
    <>
      <path d="M4 7h11M4 12h11M4 17h7" />
      <path d="M17 13v6M14 16h6" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V4" />
      <polyline points="7.5 8.5 12 4 16.5 8.5" />
      <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
    </>
  ),
  upload_file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <polyline points="14 3 14 8 19 8" />
      <path d="M12 17v-5" />
      <polyline points="9.5 14.5 12 12 14.5 14.5" />
    </>
  ),
  file_upload: (
    <>
      <path d="M12 15V4" />
      <polyline points="7.5 8.5 12 4 16.5 8.5" />
      <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11" />
      <polyline points="7.5 10.5 12 15 16.5 10.5" />
      <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
    </>
  ),
  cloud_upload: (
    <>
      <path d="M7.5 18a4.5 4.5 0 0 1-.4-8.98A5.5 5.5 0 0 1 17.8 8.2 4 4 0 0 1 18 16h-1.5" />
      <path d="M12 19v-7" />
      <polyline points="9.5 14.5 12 12 14.5 14.5" />
    </>
  ),
  play_arrow: <polygon points="7 5 19 12 7 19 7 5" />,
  play_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polygon points="10 8.5 16 12 10 15.5 10 8.5" />
    </>
  ),
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />,
  stop_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <rect x="9" y="9" width="6" height="6" rx="0.8" />
    </>
  ),
  pause_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 9v6M14 9v6" />
    </>
  ),
  send: (
    <>
      <polygon points="3 11 21 3 13 21 10.5 13.5 3 11" />
      <path d="M10.5 13.5L21 3" />
    </>
  ),
  auto_fix_high: (
    <>
      <path d="M4 20L15 9" />
      <path d="M13.5 10.5l1.5 1.5" />
      <path d="M17 4v3M15.5 5.5h3M19 11v2.5M17.75 12.25h2.5M9 4v2.5M7.75 5.25h2.5" />
    </>
  ),
  auto_mode: (
    <>
      <path d="M19 12a7 7 0 1 1-2.05-4.95" />
      <polyline points="19 4 19 8 15 8" />
      <path d="M12 8.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
    </>
  ),
  auto_awesome: (
    <>
      <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z" />
      <path d="M18.5 15l.75 2 2 .75-2 .75-.75 2-.75-2-2-.75 2-.75.75-2Z" />
    </>
  ),
  rocket_launch: (
    <>
      <path d="M14.5 4.5c2.8-.6 5-.4 5-.4s.2 2.2-.4 5c-.7 3.1-3.1 6-6.2 8.1l-3.6-3.6c2.1-3.1 5-5.5 8.2-9.1Z" />
      <circle cx="15" cy="9" r="1.2" />
      <path d="M9.3 13.6L6 13.2 4 15.5l3.6 1.5L9.1 20l2.3-2-.4-3.3" />
      <path d="M5 19l2-2" />
    </>
  ),
  toggle_on: (
    <>
      <rect x="2.5" y="7" width="19" height="10" rx="5" />
      <circle cx="16.5" cy="12" r="3" fill="currentColor" stroke="none" />
    </>
  ),
  toggle_off: (
    <>
      <rect x="2.5" y="7" width="19" height="10" rx="5" />
      <circle cx="7.5" cy="12" r="2.75" />
    </>
  ),
  visibility: (
    <>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.75" />
    </>
  ),
  visibility_off: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-3.5 4.2" />
      <path d="M6.4 6.4A16.5 16.5 0 0 0 2.5 12s3.5 6 9.5 6c1.6 0 3.1-.4 4.4-1" />
    </>
  ),
  attach_file: (
    <path d="M16.5 7.5l-7.2 7.2a2.5 2.5 0 0 0 3.5 3.5l7.2-7.2a4.2 4.2 0 0 0-6-6L6.8 12.2a6 6 0 0 0 8.5 8.5l6.2-6.2" />
  ),
  link: (
    <>
      <path d="M10 13a4.5 4.5 0 0 0 6.4.4l2.3-2.3a4.5 4.5 0 0 0-6.4-6.4l-1.3 1.3" />
      <path d="M14 11a4.5 4.5 0 0 0-6.4-.4L5.3 12.9a4.5 4.5 0 0 0 6.4 6.4l1.3-1.3" />
    </>
  ),
  link_off: (
    <>
      <path d="M9.5 14.5l-2 2a4 4 0 0 1-5.6-5.6l2.5-2.5" />
      <path d="M14.5 9.5l2-2a4 4 0 0 1 5.6 5.6l-2.5 2.5" />
      <path d="M3 3l18 18" />
    </>
  ),
  qr_code_scanner: (
    <>
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M4 16v2.5A1.5 1.5 0 0 0 5.5 20H8M16 20h2.5A1.5 1.5 0 0 0 20 18.5V16" />
      <rect x="7.5" y="7.5" width="3.5" height="3.5" rx="0.5" />
      <rect x="13" y="7.5" width="3.5" height="3.5" rx="0.5" />
      <rect x="7.5" y="13" width="3.5" height="3.5" rx="0.5" />
      <path d="M13 13h3.5v3.5" />
    </>
  ),
  star: <polygon points="12 3.5 14.6 8.8 20.5 9.6 16.2 13.7 17.2 19.5 12 16.7 6.8 19.5 7.8 13.7 3.5 9.6 9.4 8.8 12 3.5" />,

  // === Status, Security & System ===
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11.5v5" />
      <circle cx="12" cy="8.2" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  warning: (
    <>
      <path d="M10.4 4.2L2.8 17.5A1.8 1.8 0 0 0 4.4 20h15.2a1.8 1.8 0 0 0 1.6-2.5L13.6 4.2a1.8 1.8 0 0 0-3.2 0Z" />
      <path d="M12 9.5v4.2" />
      <circle cx="12" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.8" />
      <circle cx="12" cy="16" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.4a2.5 2.5 0 0 1 4.7 1.1c0 1.6-2.3 2-2.3 3.2" />
      <circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  verified: (
    <>
      <path d="M12 3l2.2 1.6 2.7-.2 1.1 2.5 2.4 1.3-.5 2.7 1.3 2.4-2 1.9-.2 2.7-2.6.8-1.8 2-2.6-.7-2.6.7-1.8-2-2.6-.8-.2-2.7-2-1.9 1.3-2.4-.5-2.7 2.4-1.3L7.1 4.4l2.7.2L12 3Z" />
      <polyline points="9 12.2 11 14.2 15.2 10" />
    </>
  ),
  verified_user: (
    <>
      <path d="M12 3l7.5 3v5.5c0 4.8-3.2 8.7-7.5 10-4.3-1.3-7.5-5.2-7.5-10V6L12 3Z" />
      <polyline points="9 12 11 14 15.5 9.5" />
    </>
  ),
  shield: <path d="M12 3l7.5 3v5.5c0 4.8-3.2 8.7-7.5 10-4.3-1.3-7.5-5.2-7.5-10V6L12 3Z" />,
  shield_lock: (
    <>
      <path d="M12 3l7.5 3v5.5c0 4.8-3.2 8.7-7.5 10-4.3-1.3-7.5-5.2-7.5-10V6L12 3Z" />
      <rect x="9.5" y="11" width="5" height="4" rx="0.8" />
      <path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" />
    </>
  ),
  security: (
    <>
      <path d="M12 3l7.5 3v5.5c0 4.8-3.2 8.7-7.5 10-4.3-1.3-7.5-5.2-7.5-10V6L12 3Z" />
      <path d="M12 7v11" />
      <path d="M8.5 11.5h7" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
      <circle cx="12" cy="15.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  lock_open: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V7.5a4 4 0 0 1 7.6-1.7" />
      <circle cx="12" cy="15.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="12" r="3.5" />
      <path d="M11.5 12H20v3M17 12v2.5" />
    </>
  ),
  vpn_key: (
    <>
      <circle cx="7.5" cy="12" r="3.5" />
      <path d="M11 12h9.5M17 12v3M20 12v2" />
    </>
  ),
  vpn_lock: (
    <>
      <circle cx="10" cy="14" r="6" />
      <path d="M4 14h12M10 8a8 8 0 0 1 0 12" />
      <rect x="15" y="5" width="6" height="5" rx="1" />
      <path d="M16.5 5V3.8a1.5 1.5 0 0 1 3 0V5" />
    </>
  ),
  gavel: (
    <>
      <path d="M14 4l6 6-2.5 2.5-6-6L14 4Z" />
      <path d="M11.5 9.5L4.5 16.5" />
      <path d="M4 20h10" />
    </>
  ),
  hourglass_top: (
    <>
      <path d="M6 4h12M6 20h12" />
      <path d="M7.5 4v3.5c0 2 2.5 3.5 4.5 4.5 2 1 4.5 2.5 4.5 4.5V20" />
      <path d="M16.5 4v3.5c0 2-2.5 3.5-4.5 4.5-2 1-4.5 2.5-4.5 4.5V20" />
    </>
  ),
  schedule: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7.5 12 12 15.2 13.8" />
    </>
  ),
  history: (
    <>
      <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" />
      <polyline points="4 4.5 4 8.5 8 8.5" />
      <polyline points="12 8 12 12 15 13.5" />
    </>
  ),
  calendar_month: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 9.5h18" />
      <path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2" />
    </>
  ),
  date_range: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 9.5h18" />
      <path d="M7.5 14h9" />
    </>
  ),
  event: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 9.5h18" />
      <rect x="13" y="13" width="4" height="4" rx="0.6" />
    </>
  ),
  event_available: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 9.5h18" />
      <polyline points="9 14.5 11.2 16.7 15.5 12.5" />
    </>
  ),
  event_busy: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 9.5h18" />
      <path d="M9.5 12.5l5 5M14.5 12.5l-5 5" />
    </>
  ),
  today: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 9.5h18" />
      <circle cx="9" cy="14.5" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  all_inclusive: (
    <path d="M18.2 16c-2.2 0-3.7-2-6.2-4-2.5-2-4-4-6.2-4a4 4 0 1 0 0 8c2.2 0 3.7-2 6.2-4 2.5-2 4-4 6.2-4a4 4 0 1 1 0 8Z" />
  ),
  power_off: (
    <>
      <path d="M12 4v5.5" />
      <path d="M6.8 6.8a7.5 7.5 0 1 0 10.4 10.4" />
      <path d="M3 3l18 18" />
    </>
  ),
  power_settings_new: (
    <>
      <path d="M12 3.5v8" />
      <path d="M6.5 6.8a7.8 7.8 0 1 0 11 0" />
    </>
  ),
  login: (
    <>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M3 12h12" />
      <polyline points="11 8 15 12 11 16" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
      <path d="M10 12h11" />
      <polyline points="17 8 21 12 17 16" />
    </>
  ),
  progress_activity: (
    <>
      <circle cx="12" cy="12" r="8.5" opacity="0.22" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" />
    </>
  ),
  wifi: (
    <>
      <path d="M3.5 9a12.5 12.5 0 0 1 17 0" />
      <path d="M6.5 12.5a8 8 0 0 1 11 0" />
      <path d="M9.5 16a4 4 0 0 1 5 0" />
      <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  wifi_off: (
    <>
      <path d="M3 3l18 18" />
      <path d="M9.5 6.8A12.5 12.5 0 0 1 20.5 9" />
      <path d="M3.5 9a12 12 0 0 1 2.7-1.9" />
      <path d="M6.5 12.5a8 8 0 0 1 2.5-1.6" />
      <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  wifi_tethering: (
    <>
      <path d="M5 17.5a9 9 0 1 1 14 0" />
      <path d="M8 14.8a5 5 0 1 1 8 0" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <path d="M12 13.5V20" />
    </>
  ),
  cloud: <path d="M7 18a4.5 4.5 0 0 1-.4-8.98A5.5 5.5 0 0 1 17.3 8.2 4 4 0 0 1 17.5 18H7Z" />,
  cloud_queue: <path d="M7 18a4.5 4.5 0 0 1-.4-8.98A5.5 5.5 0 0 1 17.3 8.2 4 4 0 0 1 17.5 18H7Z" />,
  cloud_off: (
    <>
      <path d="M3 3l18 18" />
      <path d="M17.5 18H7a4.5 4.5 0 0 1-.8-8.9" />
      <path d="M10.4 6.2A5.5 5.5 0 0 1 17.3 8.2 4 4 0 0 1 20 15" />
    </>
  ),
  public: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.5 9.5h17M3.5 14.5h17" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
    </>
  ),
  language: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.5 9.5h17M3.5 14.5h17" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
    </>
  ),
  cookie: (
    <>
      <path d="M12 3a9 9 0 1 0 9 9 3 3 0 0 1-3-3 3 3 0 0 1-3-3 3 3 0 0 1-3-3Z" />
      <circle cx="9.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="13.5" cy="14.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  preview: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 8.5h18" />
      <circle cx="12" cy="14" r="2.2" />
    </>
  ),
  cast: (
    <>
      <path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M3 16a4 4 0 0 1 4 4M3 12a8 8 0 0 1 8 8" />
      <circle cx="3.5" cy="19.5" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  light_mode: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  dark_mode: <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" />,

  // === Entities, AI & Media ===
  hub: (
    <>
      <circle cx="12" cy="12" r="2.5" />
      <circle cx="6" cy="6" r="1.75" />
      <circle cx="18" cy="6" r="1.75" />
      <circle cx="6" cy="18" r="1.75" />
      <circle cx="18" cy="18" r="1.75" />
      <path d="M7.3 7.3l2.9 2.9M16.7 7.3l-2.9 2.9M7.3 16.7l2.9-2.9M16.7 16.7l-2.9-2.9" />
    </>
  ),
  deployed_code: (
    <>
      <polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.5" />
    </>
  ),
  router: (
    <>
      <rect x="3" y="13" width="18" height="7" rx="1.75" />
      <path d="M7 16.5h2M11 16.5h2M17 13V8" />
      <path d="M14 6.5a4.5 4.5 0 0 1 6 0" />
    </>
  ),
  account_tree: (
    <>
      <rect x="3" y="4" width="5" height="5" rx="1" />
      <rect x="16" y="4" width="5" height="5" rx="1" />
      <rect x="16" y="15" width="5" height="5" rx="1" />
      <path d="M8 6.5h8M11.5 6.5v11H16" />
    </>
  ),
  account_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="9.5" r="2.5" />
      <path d="M6.8 18.2a6 6 0 0 1 10.4 0" />
    </>
  ),
  account_balance: (
    <>
      <polygon points="12 3 3 8 21 8 12 3" />
      <path d="M5 8v8M9.5 8v8M14.5 8v8M19 8v8M3 19h18" />
    </>
  ),
  account_balance_wallet: (
    <>
      <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5" />
      <rect x="15" y="11" width="6" height="4" rx="1" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="7.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  face: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="9.2" cy="10.5" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="10.5" r="0.8" fill="currentColor" stroke="none" />
      <path d="M9 14.5c.8 1.2 2 1.8 3 1.8s2.2-.6 3-1.8" />
    </>
  ),
  group: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <circle cx="16.5" cy="9" r="2.25" />
      <path d="M16 14.5a4.5 4.5 0 0 1 4.5 4.5" />
    </>
  ),
  groups: (
    <>
      <circle cx="12" cy="7.5" r="2.75" />
      <path d="M7.5 18.5a4.5 4.5 0 0 1 9 0" />
      <circle cx="5.5" cy="10" r="2" />
      <path d="M2.5 18.5a3.5 3.5 0 0 1 3.5-3.2" />
      <circle cx="18.5" cy="10" r="2" />
      <path d="M21.5 18.5a3.5 3.5 0 0 0-3.5-3.2" />
    </>
  ),
  group_work: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="8.5" r="1.5" />
      <circle cx="8.8" cy="14" r="1.5" />
      <circle cx="15.2" cy="14" r="1.5" />
    </>
  ),
  business: (
    <>
      <path d="M4 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15" />
      <path d="M13 10h6a1 1 0 0 1 1 1v9M2 20h20" />
      <path d="M7.5 8h2M7.5 12h2M7.5 16h2M16 14h1.5" />
    </>
  ),
  domain: (
    <>
      <path d="M4 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15" />
      <path d="M13 9h6a1 1 0 0 1 1 1v10M2 20h20" />
      <path d="M7 8h2M7 11.5h2M7 15h2M16 13h1.5M16 16.5h1.5" />
    </>
  ),
  work: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8.5 7V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v2" />
      <path d="M3 12.5h18" />
    </>
  ),
  home: (
    <>
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.5" />
      <path d="M10 20.5V14h4v6.5" />
    </>
  ),
  computer: (
    <>
      <rect x="3.5" y="4.5" width="17" height="11.5" rx="1.75" />
      <path d="M2 19.5h20" />
    </>
  ),
  desktop_windows: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="1.75" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  devices: (
    <>
      <path d="M4 17V6a1.5 1.5 0 0 1 1.5-1.5H18" />
      <path d="M2 17h11" />
      <rect x="14.5" y="8" width="7" height="12" rx="1.25" />
    </>
  ),
  smart_toy: (
    <>
      <path d="M12 3v3" />
      <circle cx="12" cy="3" r="0.8" fill="currentColor" stroke="none" />
      <rect x="4.5" y="6.5" width="15" height="12.5" rx="2.5" />
      <circle cx="9.2" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <path d="M9 15.5h6M2.5 11.5v3M21.5 11.5v3" />
    </>
  ),
  psychology: (
    <>
      <path d="M12 4.5a6.5 6.5 0 0 0-6.5 6.5c0 2.5 1.5 4.2 2.5 5.4V19a1.5 1.5 0 0 0 1.5 1.5h5A1.5 1.5 0 0 0 16 19v-2.6c1-1.2 2.5-2.9 2.5-5.4A6.5 6.5 0 0 0 12 4.5Z" />
      <path d="M9.5 10.5c0-1.4 1.1-2.5 2.5-2.5s2.5 1.1 2.5 2.5c0 1.2-.8 2-1.8 2.4V15" />
    </>
  ),
  psychology_alt: (
    <>
      <path d="M12 4.5a6.5 6.5 0 0 0-6.5 6.5c0 2.5 1.5 4.2 2.5 5.4V19a1.5 1.5 0 0 0 1.5 1.5h5A1.5 1.5 0 0 0 16 19v-2.6c1-1.2 2.5-2.9 2.5-5.4A6.5 6.5 0 0 0 12 4.5Z" />
      <path d="M10.2 9.5a1.8 1.8 0 0 1 3.5.7c0 1.1-1.7 1.4-1.7 2.4" />
      <circle cx="12" cy="15.2" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  neurology: (
    <>
      <path d="M9.5 4.5A3.5 3.5 0 0 0 6 8a3.2 3.2 0 0 0-2 3 3.4 3.4 0 0 0 1.2 2.6A3.4 3.4 0 0 0 8.5 18.5c1.5 0 2.8-.9 3.5-2.2" />
      <path d="M14.5 4.5A3.5 3.5 0 0 1 18 8a3.2 3.2 0 0 1 2 3 3.4 3.4 0 0 1-1.2 2.6 3.4 3.4 0 0 1-3.3 4.9c-1.5 0-2.8-.9-3.5-2.2" />
      <path d="M12 5.5v13" />
    </>
  ),
  science: (
    <>
      <path d="M9 3h6M10 3v5.5L5 17.8A1.8 1.8 0 0 0 6.6 20h10.8a1.8 1.8 0 0 0 1.6-2.2L14 8.5V3" />
      <path d="M7.2 14.5h9.6" />
    </>
  ),
  code: (
    <>
      <polyline points="8.5 7 3.5 12 8.5 17" />
      <polyline points="15.5 7 20.5 12 15.5 17" />
      <path d="M13.5 5.5l-3 13" />
    </>
  ),
  data_object: (
    <>
      <path d="M8.5 5H7a2 2 0 0 0-2 2v3a1.5 1.5 0 0 1-1.5 1.5v1A1.5 1.5 0 0 1 5 14v3a2 2 0 0 0 2 2h1.5" />
      <path d="M15.5 5H17a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 1.5 1.5v1A1.5 1.5 0 0 0 19 14v3a2 2 0 0 1-2 2h-1.5" />
    </>
  ),
  data_array: (
    <>
      <path d="M9 5H5.5v14H9" />
      <path d="M15 5h3.5v14H15" />
    </>
  ),
  chat: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-5 4V5.5Z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.4" />
      <path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4" />
    </>
  ),
  image_search: (
    <>
      <path d="M19 12V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7" />
      <path d="M3.5 15l4-3.5 3 2.5" />
      <circle cx="16.5" cy="16.5" r="3" />
      <path d="M18.7 18.7l2.3 2.3" />
    </>
  ),
  movie: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7.5 5l2.5 5M13.5 5l2.5 5" />
    </>
  ),
  music_note: (
    <>
      <path d="M11 17.5V5l7-1.5V15" />
      <circle cx="8.5" cy="17.5" r="2.5" />
      <circle cx="15.5" cy="15.5" r="2.5" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3.5" width="6" height="10" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />
    </>
  ),
  graphic_eq: <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />,
  record_voice_over: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 7.5a4.5 4.5 0 0 1 0 6M18 5.2a8 8 0 0 1 0 10.6" />
    </>
  ),
  spatial_audio: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 7.5a4.5 4.5 0 0 1 0 6" />
    </>
  ),
  speaker: (
    <>
      <rect x="6" y="3.5" width="12" height="17" rx="2" />
      <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="14.5" r="3" />
    </>
  ),
  travel_explore: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M4.5 9.5h13M4.5 12.5h13" />
      <ellipse cx="11" cy="11" rx="3" ry="7" />
      <path d="M16.2 16.2l4.3 4.3" />
    </>
  ),
  scatter_plot: (
    <>
      <path d="M4 4v16h16" />
      <circle cx="8.5" cy="14.5" r="1.5" />
      <circle cx="12" cy="9.5" r="1.5" />
      <circle cx="17" cy="7" r="1.5" />
      <circle cx="16.5" cy="14" r="1.5" />
    </>
  ),
  bolt: <polygon points="13 3 5.5 13 11.5 13 10.5 21 18.5 10.5 12.5 10.5 13 3" />,
  brush: (
    <>
      <path d="M18.5 4.5a2.1 2.1 0 0 1 1 3l-8 8-3-3 8-8a2.1 2.1 0 0 1 2 0Z" />
      <path d="M8.5 12.5c-2.5.3-3.5 2.3-3.5 4 0 1-.8 2-2 2.5 1.8.8 4.8.7 6.5-1 .8-.8 1.2-2 1-3.5" />
    </>
  ),
  menu_book: (
    <>
      <path d="M3 5.5A2.5 2.5 0 0 1 5.5 4H12v15H5.5A2.5 2.5 0 0 0 3 20.5v-15Z" />
      <path d="M21 5.5A2.5 2.5 0 0 0 18.5 4H12v15h6.5a2.5 2.5 0 0 1 2.5 1.5v-15Z" />
    </>
  ),
  folder_open: (
    <>
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l1.8 2h7A1.5 1.5 0 0 1 19 8.5V10" />
      <path d="M3 10h16.5a1.5 1.5 0 0 1 1.4 2l-2 6.5A1.5 1.5 0 0 1 17.5 19.5H4.5A1.5 1.5 0 0 1 3 18v-8Z" />
    </>
  ),
  folder_shared: (
    <>
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l1.8 2h8A1.5 1.5 0 0 1 20 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3 18V6.5Z" />
      <circle cx="12" cy="11.8" r="1.4" />
      <path d="M9.5 16a2.5 2.5 0 0 1 5 0" />
    </>
  ),
  input: (
    <>
      <path d="M14 5h5a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19h-5" />
      <path d="M3.5 12h11" />
      <polyline points="11 8.5 14.5 12 11 15.5" />
    </>
  ),
  output: (
    <>
      <path d="M10 5H5a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 5 19h5" />
      <path d="M9.5 12h11" />
      <polyline points="17 8.5 20.5 12 17 15.5" />
    </>
  ),
  volunteer_activism: (
    <>
      <path d="M12 14.5l-4.2-4a2.7 2.7 0 0 1 3.8-3.8l.4.4.4-.4a2.7 2.7 0 0 1 3.8 3.8l-4.2 4Z" />
      <path d="M4 17h4.5l2.5 1.5H17l3-2" />
    </>
  ),

  // === Registry Provider Display Icons ===
  air: (
    <>
      <path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5" />
      <path d="M3 12h15a2.5 2.5 0 1 1-2.5 2.5" />
      <path d="M3 16h8.5a2 2 0 1 1-2 2" />
    </>
  ),
  anchor: (
    <>
      <circle cx="12" cy="5.5" r="2" />
      <path d="M12 7.5V20M8.5 10.5h7" />
      <path d="M5 14a7 7 0 0 0 14 0" />
    </>
  ),
  blur_on: (
    <>
      <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="8" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="8" cy="16" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="16" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  change_history: <polygon points="12 4.5 20.5 19 3.5 19 12 4.5" />,
  design_services: (
    <>
      <path d="M4 20l4-1 10.5-10.5a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" />
      <path d="M13.5 7.5l3 3M8 7l-3.5-3.5L7.5 7l2 2" />
    </>
  ),
  developer_board: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.5" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </>
  ),
  diamond: (
    <>
      <polygon points="6.5 4.5 17.5 4.5 21 9.5 12 19.5 3 9.5 6.5 4.5" />
      <path d="M3 9.5h18M9 4.5l3 15 3-15" />
    </>
  ),
  explicit: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9.5 8.5h5M9.5 12h4M9.5 15.5h5M9.5 8.5v7" />
    </>
  ),
  flare: (
    <>
      <path d="M12 3v5M12 16v5M3 12h5M16 12h5" />
      <path d="M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" />
      <circle cx="12" cy="12" r="2" />
    </>
  ),
  flight: (
    <path d="M21 15v-2l-7.5-4.5V4.5a1.5 1.5 0 0 0-3 0v4L3 13v2l7.5-2.2V18l-2 1.5V21l3.5-1 3.5 1v-1.5l-2-1.5v-5.2L21 15Z" />
  ),
  flutter_dash: (
    <>
      <path d="M4 13c3.5-4.5 9-6.5 15-6-2 4.5-6 8.5-11 10.5" />
      <path d="M10.5 14.5l4.5 3-3.5 2" />
    </>
  ),
  local_fire_department: (
    <path d="M12.5 3.5c.8 3-1.2 4.8-2.5 6.5-1.2 1.6-1 3.5.3 4.8.4-.9 1.2-1.5 2-1.8.8 1.5 1.2 2.8.5 4.5a5 5 0 0 1-1.3 2.5A6.5 6.5 0 0 0 18 13.5c0-3.7-2.6-6.9-5.5-10Z" />
  ),
  memory: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
      <path d="M10 10h4v4h-4z" />
    </>
  ),
  pool: (
    <>
      <path d="M3 15c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0" />
      <path d="M3 19c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0" />
      <path d="M8 11V5.5a2 2 0 0 1 4 0M14 11V5.5a2 2 0 0 1 4 0" />
    </>
  ),
  restaurant: (
    <>
      <path d="M7 4v5.5a2.5 2.5 0 0 0 5 0V4M9.5 4v16" />
      <path d="M17 4v16M17 4c1.8 1.5 2.5 3.8 2.5 6.5H17" />
    </>
  ),
  speed: (
    <>
      <path d="M4.5 16.5a8.5 8.5 0 1 1 15 0" />
      <path d="M12 13l4-4" />
      <circle cx="12" cy="13" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  storefront: (
    <>
      <path d="M4 9l1.5-4.5h13L20 9" />
      <path d="M4 9a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0" />
      <path d="M5.5 11v8.5h13V11" />
      <path d="M10 19.5V14h4v5.5" />
    </>
  ),
  surfing: (
    <>
      <path d="M3 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" />
      <circle cx="13" cy="5.5" r="1.5" />
      <path d="M9 12l4-3 3.5 3.5-5 3.5" />
    </>
  ),
  tag: (
    <>
      <path d="M4 9h16M4 15h16M10 4L8 20M16 4l-2 16" />
    </>
  ),
  water_drop: (
    <path d="M12 3.5C12 3.5 6 10.5 6 14.5a6 6 0 0 0 12 0c0-4-6-11-6-11Z" />
  ),
};

const FALLBACK_ICON = (
  <>
    <rect x="5" y="5" width="14" height="14" rx="2.5" />
    <circle cx="12" cy="12" r="2.25" />
  </>
);

export default function Icon({
  name,
  size,
  className,
  style,
  filled = false,
  spin = false,
  strokeWidth = 1.6,
  ...props
}) {
  if (!name) return null;

  const hasExplicitSize = size !== undefined && size !== null && size !== "";
  const hasBoxSize = HAS_BOX_SIZE_RE.test(className || "");
  const hasTextSize = HAS_TEXT_SIZE_RE.test(className || "");
  const hasDisplay = HAS_DISPLAY_RE.test(className || "");
  const hasFontSizeStyle = Boolean(style && style.fontSize !== undefined);
  const shouldSpin = spin || name === "progress_activity";

  let widthProp;
  let heightProp;
  let sizingClass = "";

  if (hasExplicitSize) {
    widthProp = size;
    heightProp = size;
  } else if (hasBoxSize) {
    // Tailwind size-*/w-*/h-* drives dimensions directly
  } else if (hasTextSize || hasFontSizeStyle) {
    sizingClass = "w-[1em] h-[1em]";
  } else {
    widthProp = 20;
    heightProp = 20;
  }

  const paths = ICON_PATHS[name] || FALLBACK_ICON;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={widthProp}
      height={heightProp}
      fill="none"
      stroke="currentColor"
      strokeWidth={filled ? Math.max(Number(strokeWidth) || 1.6, 1.95) : strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(
        !hasDisplay && "inline-block",
        "shrink-0 align-middle",
        sizingClass,
        shouldSpin && !(className || "").includes("animate-spin") && "animate-spin",
        className
      )}
      style={style}
      {...props}
    >
      {paths}
    </svg>
  );
}

Icon.propTypes = {
  name: PropTypes.string,
  size: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  className: PropTypes.string,
  style: PropTypes.object,
  filled: PropTypes.bool,
  spin: PropTypes.bool,
  strokeWidth: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
};
