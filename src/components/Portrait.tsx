import React from 'react';

interface PortraitProps {
  generalId: number;
  width?: number;
  className?: string;
}

const COLS = 19;
const ROWS = 18;
const SRC_W = 72;
const SRC_H = 75;

export const Portrait: React.FC<PortraitProps> = ({ generalId, width = 56, className = '' }) => {
  const height = Math.round((width * SRC_H) / SRC_W);

  if (!generalId || generalId < 1 || generalId > 333) {
    return (
      <div
        className={`portrait-frame ${className}`}
        style={{
          width,
          height,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#7a6b54',
          fontSize: 12,
        }}
      >
        虛位
      </div>
    );
  }

  const idx = generalId - 1;
  const col = idx % COLS;
  const row = Math.floor(idx / COLS);

  return (
    <div
      className={`portrait-frame ${className}`}
      style={{
        width,
        height,
        backgroundImage: 'url(./assets/portraits.png)',
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${COLS * width}px ${ROWS * height}px`,
        backgroundPosition: `-${col * width}px -${row * height}px`,
        imageRendering: 'pixelated',
      }}
      aria-label={`武將 #${generalId}`}
    />
  );
};
