import React from 'react';

const EMBERS = [
  { left: '8%', delay: '0s', duration: '9.5s', size: 4 },
  { left: '19%', delay: '-3.1s', duration: '11.2s', size: 3 },
  { left: '34%', delay: '-6.4s', duration: '10.4s', size: 5 },
  { left: '52%', delay: '-1.8s', duration: '12.6s', size: 3 },
  { left: '68%', delay: '-4.9s', duration: '9.8s', size: 4 },
  { left: '81%', delay: '-7.5s', duration: '11.8s', size: 3 },
  { left: '92%', delay: '-2.6s', duration: '10.1s', size: 4 },
];

export const AnimeBackdrop: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="sagb-anime-backdrop pointer-events-none fixed inset-0 z-[20] overflow-hidden opacity-80 no-print"
    >
      {/* Subtle drifting halftone/wave optical wash (pure GPU translate3d) */}
      <span className="sagb-wave-wash" />

      {/* Subtle sweeping diagonal katana speed-lines */}
      <span className="sagb-speed-line sagb-speed-line-1" />
      <span className="sagb-speed-line sagb-speed-line-2" />
      <span className="sagb-speed-line sagb-speed-line-3" />

      {/* Drifting crimson anime embers */}
      {EMBERS.map((ember, idx) => (
        <span
          key={idx}
          className="sagb-ember"
          style={{
            left: ember.left,
            width: `${ember.size}px`,
            height: `${ember.size}px`,
            animationDelay: ember.delay,
            animationDuration: ember.duration,
          }}
        />
      ))}
    </div>
  );
};
