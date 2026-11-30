"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/**
 * Custom architectural brand emblem for IR-Gateway (Obsidian × Scarlet × Warm Paper).
 * Designed with pure geometric SVG paths so it scales crisply from 16px to 512px.
 */
export default function BrandMark({
  size = 32,
  framed = true,
  className,
  title = "IR-Gateway",
  ...props
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      role="img"
      aria-label={title}
      className={cn("inline-block shrink-0", className)}
      {...props}
    >
      {framed && (
        <rect
          x="1.25"
          y="1.25"
          width="29.5"
          height="29.5"
          rx="6.5"
          fill="#191918"
          stroke="#d62028"
          strokeWidth="1.5"
        />
      )}

      {/* Architectural "I" pillar */}
      <path
        d="M8 8.5H12M10 8.5V19.5M8 19.5H12"
        stroke="#F4F1EA"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Architectural "R" routing arch & leg */}
      <path
        d="M15.5 19.5V8.5H20.4C22.4 8.5 23.75 9.75 23.75 11.65C23.75 13.55 22.4 14.8 20.4 14.8H15.5M19.5 14.8L23.9 19.5"
        stroke="#F4F1EA"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Scarlet gateway signal rail & terminal node */}
      <path
        d="M8 23.8H20.2"
        stroke="#d62028"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="23.4" cy="23.8" r="1.85" fill="#d62028" />
    </svg>
  );
}

BrandMark.propTypes = {
  size: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  framed: PropTypes.bool,
  className: PropTypes.string,
  title: PropTypes.string,
};
