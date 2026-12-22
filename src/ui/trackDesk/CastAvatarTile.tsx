import { useState } from "react";
import { castInitials, resolveCastAvatar } from "./castMedia.ts";

interface CastAvatarTileProps {
  id: string;
  name: string;
  color: string;
  size?: "sm" | "md";
}

export function CastAvatarTile({ id, name, color, size = "md" }: CastAvatarTileProps) {
  const [failed, setFailed] = useState(false);
  const avatar = failed ? null : resolveCastAvatar(id);
  const boxCls = size === "sm" ? "size-7 rounded-md text-[10px]" : "size-10 rounded-lg text-xs";

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-[#4a3c2d] bg-[#0e0b08] shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)] ${boxCls}`}
      style={{ boxShadow: `inset 0 0 0 1px ${color}33, 0 2px 6px rgba(0,0,0,0.45)` }}
    >
      {avatar ? (
        <img
          src={avatar.url}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={
            avatar.kind === "cutout"
              ? "size-full bg-[#1e1812] object-contain object-top p-0.5"
              : "size-full object-cover object-top"
          }
        />
      ) : (
        <div
          className="flex size-full items-center justify-center font-mono font-bold tracking-wider"
          style={{
            background: `linear-gradient(145deg, ${color}36 0%, #15110d 100%)`,
            color: "#f4ecdd",
          }}
        >
          {castInitials(name)}
        </div>
      )}
    </div>
  );
}
