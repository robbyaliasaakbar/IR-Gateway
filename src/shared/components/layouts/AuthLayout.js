"use client";

import PropTypes from "prop-types";

export default function AuthLayout({ children }) {
  return (
    <div className="shell-obsidian min-h-screen flex flex-col relative bg-[#282827] text-[#F4F1EA] overflow-x-hidden selection:bg-[#d62028]/25 selection:text-[#FFFFFF]">
      {/* Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 z-10 w-full h-full">
        {children}
      </main>
    </div>
  );
}

AuthLayout.propTypes = {
  children: PropTypes.node.isRequired,
};
