import React from "react";

interface SensoriumLogoProps {
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  showText?: boolean;
  showBadge?: boolean;
  badgeText?: string;
  className?: string;
  variant?: "obsidian" | "luminescent" | "minimal";
}

export default function SensoriumLogo({
  size = "md",
  showText = true,
  showBadge = true,
  badgeText = "CAFM PRO",
  className = "",
  variant = "obsidian"
}: SensoriumLogoProps) {
  // Tailles de l'image selon le variant de taille
  const imgSize = {
    xs: "h-5 w-auto",
    sm: "h-7 w-auto",
    md: "h-9 w-auto",
    lg: "h-11 w-auto",
    xl: "h-16 w-auto",
  }[size];

  // Badge dimensions (inchangées)
  const badgeDim = {
    xs: "text-[8px] px-1.5",
    sm: "text-[9px] px-2 py-0.5",
    md: "text-[10px] px-2 py-0.5",
    lg: "text-xs px-2.5 py-0.5",
    xl: "text-xs px-3 py-1",
  }[size];

  // En mode dark, le logo blanc sur fond transparent est affiché
  // En mode light, le logo original (fond blanc) est affiché
  return (
    <div className={`flex items-center gap-2 select-none ${className}`}>
      {/* Nouveau logo SENSORIUM CAFM PRO */}
      <img
        src="/logo-cafm-pro.png"
        alt="SENSORIUM CAFM PRO"
        className={`${imgSize} object-contain transition-all duration-300 hover:opacity-80 dark:invert`}
        onError={(e) => {
          (e.target as HTMLImageElement).src = '/logo-icon.png';
        }}
      />

      {/* Badge optionnel */}
      {showText && showBadge && badgeText && badgeText !== "CAFM PRO" && (
        <span className={`font-mono font-medium tracking-wider uppercase rounded-full bg-white/[0.06] text-neutral-300 border border-white/[0.1] ${badgeDim}`}>
          {badgeText}
        </span>
      )}
    </div>
  );
}
