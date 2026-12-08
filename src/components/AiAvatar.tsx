import React from 'react';

interface AiAvatarProps {
  isSpeaking: boolean;
  personality: string;
}

export const AiAvatar: React.FC<AiAvatarProps> = ({ isSpeaking, personality }) => {
  return (
    <div className="relative flex items-center justify-center gap-3 py-0.5">
      <div className="relative flex items-center justify-center">
        {/* Outer Glowing Pulse Ring when speaking */}
        {isSpeaking && (
          <div className="absolute w-16 h-16 rounded-full bg-teal-400/20 animate-ping pointer-events-none" />
        )}

        {/* Compact Avatar Head Circle */}
        <div
          className={`relative w-13 h-13 rounded-full bg-gradient-to-tr from-indigo-600 via-indigo-500 to-teal-400 p-0.5 shadow-lg transition-transform duration-300 ${
            isSpeaking ? 'scale-105' : 'scale-100 animate-pulse'
          }`}
        >
          <div className="w-full h-full rounded-full bg-slate-900 flex flex-col items-center justify-center relative overflow-hidden text-white">
            {/* Background Ambient Glow */}
            <div className="absolute inset-0 bg-gradient-to-t from-indigo-600/40 to-transparent" />

            {/* Eyes */}
            <div className="flex items-center gap-2.5 z-10 mb-1">
              <div
                className={`w-2 h-2 bg-teal-300 rounded-full transition-all duration-150 ${
                  isSpeaking ? 'scale-y-75' : 'animate-bounce'
                }`}
              />
              <div
                className={`w-2 h-2 bg-teal-300 rounded-full transition-all duration-150 ${
                  isSpeaking ? 'scale-y-75' : 'animate-bounce [animation-delay:0.2s]'
                }`}
              />
            </div>

            {/* Animated Mouth */}
            <div className="z-10 mt-0.5">
              {isSpeaking ? (
                <div className="w-4 h-2.5 bg-teal-400 rounded-full animate-bounce [animation-duration:0.25s]" />
              ) : (
                <div className="w-3.5 h-1 bg-teal-300/80 rounded-full" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Name tag beside avatar to save vertical space */}
      <div className="text-left">
        <div className="text-xs font-bold text-white capitalize flex items-center gap-1.5">
          <span>AI Buddy ({personality})</span>
          <span
            className={`w-2 h-2 rounded-full ${
              isSpeaking ? 'bg-teal-400 animate-ping' : 'bg-emerald-400'
            }`}
          />
        </div>
        <div className="text-[10px] text-indigo-200/80">
          {isSpeaking ? 'Speaking / Listening...' : 'Ready to chat in English'}
        </div>
      </div>
    </div>
  );
};
