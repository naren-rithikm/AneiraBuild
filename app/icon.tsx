import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const size = { width: 192, height: 192 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#FAF7F2',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#334F65',
          fontSize: 140,
          fontFamily: 'serif',
          fontWeight: 400,
        }}
      >
        A
      </div>
    ),
    { ...size },
  );
}
