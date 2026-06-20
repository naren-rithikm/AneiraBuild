import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#334F65',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#C9A961',
          fontSize: 130,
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
