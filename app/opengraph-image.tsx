import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Aneira — A quiet language of luxury.';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#FAF7F2',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#334F65',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ fontSize: 60, letterSpacing: 12, textTransform: 'uppercase' }}>Aneira</div>
        <div
          style={{
            fontSize: 100,
            fontStyle: 'italic',
            color: '#C9A961',
            marginTop: 30,
            fontWeight: 300,
          }}
        >
          A quiet language of luxury.
        </div>
        <div
          style={{
            fontSize: 24,
            marginTop: 60,
            letterSpacing: 6,
            textTransform: 'uppercase',
            opacity: 0.6,
          }}
        >
          Since 1986 · Chennai
        </div>
      </div>
    ),
    { ...size },
  );
}
