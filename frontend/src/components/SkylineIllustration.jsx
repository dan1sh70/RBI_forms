// Flat line-art city skyline for the login hero. Drawn for HoldOnn: soft blues,
// navy outlines, a saffron accent on the bank and flag.
const INK = '#2c3c85';
const BODY = '#f5f8ff';
const PANE = '#a9c1f5';
const PANE_DARK = '#7194e8';
const HAZE = '#e2eafb';
const SAFFRON = '#ff9933';
const GROUND = 300;

function Windows({ x, y, cols, rows, w, h, gx, gy, alt = true }) {
  const out = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out.push(
        <rect
          key={`${r}-${c}`}
          x={x + c * (w + gx)}
          y={y + r * (h + gy)}
          width={w}
          height={h}
          fill={alt && (r + c) % 3 === 0 ? PANE_DARK : PANE}
          stroke={INK}
          strokeWidth="1.5"
        />,
      );
    }
  }
  return <g>{out}</g>;
}

function Tree({ x }) {
  return (
    <g>
      <line x1={x} y1={GROUND} x2={x} y2={GROUND - 14} stroke={INK} strokeWidth="2" />
      <path d={`M${x} ${GROUND - 46} L${x + 11} ${GROUND - 14} L${x - 11} ${GROUND - 14} Z`} fill={BODY} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    </g>
  );
}

function Lamp({ x }) {
  return (
    <g stroke={INK} strokeWidth="2" fill="none">
      <line x1={x} y1={GROUND} x2={x} y2={GROUND - 30} />
      <path d={`M${x - 7} ${GROUND - 30} h14`} />
      <circle cx={x - 7} cy={GROUND - 27} r="2.5" fill={PANE} />
      <circle cx={x + 7} cy={GROUND - 27} r="2.5" fill={PANE} />
    </g>
  );
}

function Cloud({ x, y, s = 1 }) {
  return (
    <path
      d={`M${x} ${y} h${60 * s} M${x + 10 * s} ${y} a${10 * s} ${10 * s} 0 0 1 ${16 * s} -8 a${13 * s} ${13 * s} 0 0 1 ${24 * s} 2 a${8 * s} ${8 * s} 0 0 1 ${10 * s} 6`}
      fill="none"
      stroke="#b9c9ef"
      strokeWidth="2"
      strokeLinecap="round"
    />
  );
}

export default function SkylineIllustration({ className = '' }) {
  return (
    <svg
      viewBox="0 0 1440 320"
      preserveAspectRatio="xMidYMax slice"
      className={className}
      role="img"
      aria-label="City skyline illustration"
    >
      {/* Clouds */}
      <Cloud x={90} y={70} />
      <Cloud x={470} y={40} s={0.8} />
      <Cloud x={940} y={60} s={0.9} />
      <Cloud x={1290} y={36} />
      <Cloud x={700} y={150} s={0.7} />

      {/* Hazy background towers */}
      <g fill={HAZE}>
        <rect x="110" y="120" width="70" height="180" />
        <rect x="280" y="90" width="60" height="210" />
        <rect x="530" y="150" width="80" height="150" />
        <rect x="640" y="190" width="60" height="110" />
        <rect x="760" y="170" width="70" height="130" />
        <path d="M860 300 V150 l30 -30 l30 30 V300 Z" />
        <rect x="1110" y="110" width="60" height="190" />
        <rect x="1230" y="140" width="50" height="160" />
        <rect x="1390" y="160" width="60" height="140" />
      </g>
      <g fill="#ffffff" opacity="0.7">
        {[130, 150, 300, 318, 552, 578, 1128, 1146].map((x) => (
          <rect key={x} x={x} y={x < 400 ? 140 : x < 700 ? 170 : 130} width="10" height="140" />
        ))}
      </g>

      {/* 1. Tall tower, far left */}
      <rect x="10" y="60" width="120" height="240" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <rect x="4" y="52" width="132" height="12" fill={PANE} stroke={INK} strokeWidth="2.5" />
      <line x1="70" y1="52" x2="70" y2="28" stroke={INK} strokeWidth="2.5" />
      <Windows x={24} y={78} cols={4} rows={9} w={18} h={16} gx={7} gy={8} />
      <rect x="52" y="270" width="36" height="30" fill={PANE} stroke={INK} strokeWidth="2.5" />

      {/* 2. Bank with columns and pediment */}
      <path d="M140 150 L235 108 L330 150 Z" fill={BODY} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="235" cy="136" r="9" fill={SAFFRON} stroke={INK} strokeWidth="2" />
      <rect x="146" y="150" width="178" height="12" fill={PANE} stroke={INK} strokeWidth="2.5" />
      <rect x="152" y="162" width="166" height="124" fill={BODY} stroke={INK} strokeWidth="2.5" />
      {[166, 196, 226, 256, 286].map((x) => (
        <rect key={x} x={x} y="170" width="14" height="108" fill="#ffffff" stroke={INK} strokeWidth="2" />
      ))}
      <rect x="140" y="286" width="190" height="14" fill={PANE} stroke={INK} strokeWidth="2.5" />

      {/* 3. Slim tower with antenna */}
      <rect x="342" y="96" width="86" height="204" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <rect x="360" y="80" width="50" height="16" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <line x1="385" y1="80" x2="385" y2="50" stroke={INK} strokeWidth="2.5" />
      <circle cx="385" cy="48" r="3" fill={SAFFRON} />
      {Array.from({ length: 11 }).map((_, i) => (
        <rect key={i} x="354" y={110 + i * 16} width="62" height="9" fill={i % 4 === 1 ? PANE_DARK : PANE} stroke={INK} strokeWidth="1.5" />
      ))}

      {/* 4. Glass office with a sloped roof */}
      <path d="M440 300 V170 L560 130 V300 Z" fill={PANE} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      {[470, 500, 530].map((x) => (
        <line key={x} x1={x} y1={300} x2={x} y2={170 - ((x - 440) / 120) * 40} stroke={INK} strokeWidth="2" />
      ))}
      {[200, 230, 260].map((y) => (
        <line key={y} x1="440" y1={y} x2="560" y2={y} stroke={INK} strokeWidth="2" />
      ))}
      <path d="M452 196 l30 -12 M488 210 l40 -16" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
      <rect x="480" y="276" width="40" height="24" fill={BODY} stroke={INK} strokeWidth="2.5" />

      {/* Low street in the middle */}
      <Tree x={585} />
      <Lamp x={620} />
      <rect x="640" y="236" width="110" height="64" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <path d="M634 236 h122 l-8 -16 h-106 Z" fill={PANE} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <Windows x={652} y={248} cols={3} rows={1} w={24} h={18} gx={9} gy={0} alt={false} />
      <rect x="680" y="274" width="30" height="26" fill={PANE_DARK} stroke={INK} strokeWidth="2" />
      <Lamp x={780} />
      <g>
        <circle cx="812" cy="293" r="6" fill="none" stroke={INK} strokeWidth="1.8" />
        <circle cx="832" cy="293" r="6" fill="none" stroke={INK} strokeWidth="1.8" />
        <path d="M812 293 l7 -10 h8 l5 10 M819 283 l-2 -4 h-4" fill="none" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      </g>
      <Tree x={858} />

      {/* 5. Gabled house */}
      <rect x="880" y="190" width="100" height="110" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <path d="M872 194 L930 140 L988 194" fill="none" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M880 190 L930 144 L980 190 Z" fill={PANE} stroke={INK} strokeWidth="2" />
      <circle cx="930" cy="172" r="8" fill="#ffffff" stroke={INK} strokeWidth="2" />
      <Windows x={896} y={206} cols={3} rows={2} w={16} h={18} gx={14} gy={12} alt={false} />
      <rect x="918" y="268" width="24" height="32" fill={PANE_DARK} stroke={INK} strokeWidth="2" />

      {/* 6. Glass tower */}
      <rect x="996" y="110" width="130" height="190" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <rect x="1010" y="96" width="102" height="14" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <Windows x={1008} y={124} cols={4} rows={7} w={22} h={18} gx={6} gy={6} />
      <rect x="1040" y="282" width="42" height="18" fill={PANE} stroke={INK} strokeWidth="2" />

      {/* 7. Mid-rise with flag */}
      <rect x="1140" y="170" width="96" height="130" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <line x1="1188" y1="170" x2="1188" y2="132" stroke={INK} strokeWidth="2" />
      <path d="M1188 132 h22 l-5 7 l5 7 h-22 Z" fill={SAFFRON} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      {[184, 210, 236, 262].map((y) => (
        <rect key={y} x="1152" y={y} width="72" height="14" fill={PANE} stroke={INK} strokeWidth="1.5" />
      ))}
      <Tree x={1252} />

      {/* 8. Tall tower, far right */}
      <rect x="1270" y="70" width="140" height="230" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <rect x="1300" y="46" width="40" height="24" fill={BODY} stroke={INK} strokeWidth="2.5" />
      <rect x="1310" y="54" width="20" height="10" fill={PANE} stroke={INK} strokeWidth="1.5" />
      <line x1="1380" y1="70" x2="1380" y2="42" stroke={INK} strokeWidth="2.5" />
      <Windows x={1284} y={86} cols={4} rows={8} w={24} h={18} gx={8} gy={7} />
      <rect x="1320" y="276" width="40" height="24" fill={PANE} stroke={INK} strokeWidth="2.5" />

      {/* Ground and road */}
      <rect x="0" y={GROUND} width="1440" height="20" fill="#eef3ff" />
      <line x1="0" y1={GROUND} x2="1440" y2={GROUND} stroke={INK} strokeWidth="2.5" />
      <path d="M0 311 H1440" stroke="#c7d5f5" strokeWidth="2" strokeDasharray="22 18" />
    </svg>
  );
}
