import { useId, type CSSProperties } from 'react'
import './hero-emblem.css'

// All contours use the coordinates of the original transparent 1402 × 1122 renders.
// Each piece samples the same image, so there are no extra sprite downloads.
const tiles = [
  { shift: "translate(0 -41)", x: 663, y: 187, w: 216, h: 208, angle: 11, dx: 32, dy: -23, period: 5.8 },
  { shift: "translate(34 -12)", x: 1056, y: 292, w: 218, h: 214, angle: 11, dx: 24, dy: 34, period: 6.6 },
  { shift: "translate(14 0)", x: 1126, y: 591, w: 194, h: 200, angle: 14, dx: 20, dy: -36, period: 5.5 },
  { shift: "translate(-20 -8)", x: 285, y: 641, w: 188, h: 190, angle: -9, dx: -27, dy: 29, period: 6.2 },
  { shift: "translate(-20 -18)", x: 289, y: 367, w: 190, h: 182, angle: 16, dx: -24, dy: -30, period: 5.2 },
]

const letter = 'M465 735 V364 Q465 324 491 323 H567 Q591 322 610 344 L774 541 L780 423 Q780 401 802 386 L875 330 Q894 318 914 331 Q915 337 915 355 V723 Q915 755 886 755 H808 Q786 755 767 734 L592 508 V679 Q592 695 577 704 L506 744 Q465 759 465 735Z'
const deck = 'M360 766 Q358 741 430 729 L625 696 Q678 686 743 696 L952 729 Q1023 740 1023 764 Q1023 783 958 795 L755 832 Q684 845 615 832 L425 796 Q360 784 360 766Z'
const rim = 'M276 868 Q273 888 336 902 L617 968 Q679 984 751 970 L1049 906 Q1106 894 1106 872'

export default function HeroEmblem() {
  const id = useId()
  const ref = (name: string) => '#' + id + name
  const paint = (name: string) => 'url(' + ref(name) + ')'

  return <div className="novix-hero-art">
    <div className="novix-art-glow" />
    <svg className="nv-emblem" viewBox="0 0 1402 1122" role="img"
      aria-label="Chữ N xanh NOVIX trên bệ kính, bao quanh bởi năm biểu tượng phần mềm">
      <defs>
        <g id={id + 'art'}>
          <image className="novix-hero-light" width="1402" height="1122" href="/novix-hero-v2-light.webp" />
          <image className="novix-hero-dark" width="1402" height="1122" href="/novix-hero-v2-dark.webp" />
        </g>
        <clipPath id={id + 'letter'}><path d={letter} /></clipPath>
        <clipPath id={id + 'base'}>
          <path d="M0 770 H350 V764 L688 798 L1035 764 V770 H1402 V1122 H0Z" />
        </clipPath>
        <linearGradient id={id + 'glass'} x2="0" y2="1">
          <stop stopColor="var(--deck-edge)" />
          <stop offset=".58" stopColor="var(--deck-face)" />
          <stop offset="1" stopColor="var(--deck-edge)" />
        </linearGradient>
        <radialGradient id={id + 'pool'}>
          <stop stopColor="var(--pool-core)" />
          <stop offset=".52" stopColor="var(--pool-color)" stopOpacity=".68" />
          <stop offset="1" stopColor="var(--pool-color)" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id + 'surface'}><path d={deck} /></clipPath>
        <linearGradient id={id + 'reflection'} x2="0" y2="1">
          <stop stopColor="white" />
          <stop offset="1" stopColor="black" />
        </linearGradient>
        <mask id={id + 'soften'} maskUnits="userSpaceOnUse" x="420" y="740" width="540" height="95">
          <rect x="420" y="740" width="540" height="95" fill={paint('reflection')} />
        </mask>
        <radialGradient id={id + 'star'}>
          <stop stopColor="white" />
          <stop offset=".28" stopColor="var(--spark)" stopOpacity=".9" />
          <stop offset="1" stopColor="var(--halo)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'shine'}>
          <stop stopColor="aqua" stopOpacity="0" />
          <stop offset=".42" stopColor="aqua" stopOpacity=".22" />
          <stop offset=".53" stopColor="white" stopOpacity=".77" />
          <stop offset=".58" stopColor="white" stopOpacity=".36" />
          <stop offset="1" stopColor="aqua" stopOpacity="0" />
        </linearGradient>
        <path id={id + 'orbit'} pathLength="100" d="M1250 389 A564 220 -10 1 1 139 585 A564 220 -10 1 1 1250 389" />
        {tiles.map(({ x, y, w, h, angle }, i) => <clipPath key={i} id={id + 'tile' + i}>
          <rect x={x-w/2} y={y-h/2} width={w} height={h} rx="43" transform={`rotate(${angle} ${x} ${y})`} />
        </clipPath>)}
      </defs>

      <g className="nv-orbit-depth" fill="none" strokeLinecap="round">
        <use href={ref('orbit')} stroke="var(--halo)" strokeWidth="2.5" opacity=".48" />
        <g className="nv-orbit-flare">
          <use href={ref('orbit')} stroke="var(--halo)" strokeWidth="6" strokeDasharray="10 40" opacity=".45" />
          <use href={ref('orbit')} stroke="var(--spark)" strokeWidth="5" strokeDasharray="5 45" strokeDashoffset="-5" />
          <use href={ref('orbit')} stroke="var(--spark)" strokeWidth="26" strokeDasharray=".01 49.99" strokeDashoffset="-10" opacity=".28" />
          <use href={ref('orbit')} stroke="white" strokeWidth="11" strokeDasharray=".01 49.99" strokeDashoffset="-10" />
        </g>
      </g>

      <use href={ref('art')} clipPath={paint('base')} />
      <g className="nv-deck">
        <path d={deck} fill={paint('glass')} stroke="var(--deck-rim)" strokeWidth="4" />
        <g clipPath={paint('surface')}>
          <ellipse cx="690" cy="760" rx="344" ry="76" fill={paint('pool')} opacity=".36" />
          <g className="nv-reflection">
            <g mask={paint('soften')}>
              <g transform="translate(0 1200) scale(1 -.6)">
                <use href={ref('art')} clipPath={paint('letter')} opacity=".56" />
              </g>
            </g>
            <ellipse cx="524" cy="752" rx="112" ry="20" fill={paint('pool')} />
            <ellipse cx="841" cy="754" rx="123" ry="20" fill={paint('pool')} />
          </g>
          <ellipse cx="690" cy="760" rx="265" ry="43" stroke="var(--deck-rim)" strokeWidth="2" fill="none" />
          <ellipse className="nv-pulse-ring" cx="690" cy="760" rx="265" ry="43" stroke="var(--spark)"
            strokeWidth="3" opacity="0" fill="none" />
        </g>
      </g>
      <path className="nv-rim" d={rim} stroke="var(--spark)" strokeWidth="5" strokeLinecap="round"
        fill="none" pathLength="100" strokeDasharray="14 110" />

      <g className="nv-emblem-core">
        <g clipPath={paint('letter')}>
          <use href={ref('art')} />
          <g transform="skewX(-24)">
            <rect className="nv-light-sweep" x="265" y="305" width="214" height="468" fill={paint('shine')} />
          </g>
        </g>
      </g>

      {[[422, 220], [859, 142], [991, 550], [387, 494], [1214, 431]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <g className="nv-stardust" style={{ animationDelay: (-i * 1.4) + 's' }}>
            <circle r="22" fill={paint('star')} />
            <circle r="5" fill="white" />
          </g>
        </g>
      ))}

      <g className="nv-tile-depth">
        {tiles.map(({ x, y, dx, dy, period, shift }, i) => (
          <g key={i} transform={shift}>
            <g className="nv-tile-enter" style={{
              transformOrigin: `${x}px ${y}px`, animationDelay: (i * 85) + 'ms',
            }}>
              <g className="nv-glass-tile" style={{
                transformOrigin: `${x}px ${y}px`, '--drift-x': dx + 'px', '--drift-y': dy + 'px',
                '--drift-angle': (dx > 0 ? -3 : 3) + 'deg', animationDuration: period + 's',
                animationDelay: `${-i * 1.23}s, ${-i * 1.23 - period / 4}s`,
              } as CSSProperties}>
                <ellipse cx={x} cy={y+18} rx="150" ry="136" opacity=".24" fill={paint('pool')} />
                <use href={ref('art')} clipPath={paint('tile' + i)} />
              </g>
            </g>
          </g>
        ))}
      </g>
    </svg>
    <div className="novix-art-caption"><span /> SOFTWARE. <strong>SIMPLIFIED.</strong></div>
  </div>
}
