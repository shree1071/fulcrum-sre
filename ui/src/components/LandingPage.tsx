import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Eye,
  GitCommit,
  GitPullRequest,
  History,
  Pencil,
  Play,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { ConnectorView, EvalCompareReport, IncidentRecord, MCPServerView, SystemState } from '../types';
import { RunLoreMascotIcon, MOOD_PALETTE, buildSpriteRows } from './RunLoreMascot';

interface Props {
  state: SystemState | null;
  incidents: IncidentRecord[];
  connectors: ConnectorView[];
  mcpServers: MCPServerView[];
  evalReport: EvalCompareReport | null;
  busy: boolean;
  onQuickConnect: (body: { id: string; connected: boolean; endpoint?: string; account_label?: string }) => Promise<void>;
  onOpenWizard: () => void;
  onEnterWorkbench: (
    targetPage?: 'dashboard' | 'investigations' | 'faults' | 'models' | 'mcp' | 'policies' | 'slack_prs' | 'eval',
    focusConnectorId?: string,
  ) => void;
}

const ORBITAL_LOGOS = [
  { id: 'github', label: 'GitHub', logo: '/logos/github.svg', invertDark: true, x: 180, y: 24, color: '#828fff', dur: '2.1s' },
  { id: 'grafana', label: 'Grafana', logo: '/logos/grafana.svg', invertDark: false, x: 278, y: 50, color: '#e45a2d', dur: '2.6s' },
  { id: 'kubectl', label: 'Kubernetes', logo: '/logos/kubernetes.svg', invertDark: false, x: 316, y: 115, color: '#27a644', dur: '2.0s' },
  { id: 'slack', label: 'Slack', logo: '/logos/slack.png', invertDark: false, x: 278, y: 180, color: '#828fff', dur: '2.8s' },
  { id: 'datadog', label: 'Datadog', logo: '/logos/datadog.svg', invertDark: false, x: 180, y: 206, color: '#5e6ad2', dur: '2.3s' },
  { id: 'pagerduty', label: 'PagerDuty', logo: '/logos/pagerduty.svg', invertDark: false, x: 82, y: 180, color: '#27a644', dur: '2.5s' },
  { id: 'gcp', label: 'Google Cloud', logo: '/logos/gcp.svg', invertDark: false, x: 44, y: 115, color: '#e45a2d', dur: '2.2s' },
  { id: 'gemini', label: 'Gemini', logo: '/logos/google.svg', invertDark: false, x: 82, y: 50, color: '#828fff', dur: '2.4s' },
];

const HERO_SCENARIOS = [
  {
    id: 'rollout',
    tab: 'Bad Rollout',
    alert: 'boutique/checkoutservice · CrashLoop',
    change: 'PR #482 · env TIMEOUT_MS: 2500 → 120',
    evidence: ['gitops/pr-482 diff deploy.yaml', 'prometheus http_5xx 0.1% → 38.4%'],
    action: 'revert_pr #482 (human-gated)',
    conf: '94%',
  },
  {
    id: 'netpol',
    tab: 'NetworkPolicy',
    alert: 'boutique/paymentservice · DialTimeout',
    change: 'CiliumNetworkPolicy payment-egress-deny',
    evidence: ['hubble DROPPED tcp:443 -> stripe', 'kube_events Policy enforced 11:40Z'],
    action: 'suspend CiliumPolicy (dry-run ready)',
    conf: '92%',
  },
  {
    id: 'oom',
    tab: 'Memory Leak',
    alert: 'demo/redis-cart · OOMKilled (137)',
    change: 'Helm rev 19 · limits.memory 512Mi → 128Mi',
    evidence: ['pod_status exitCode=137 reason=OOMKilled', 'metrics rss_bytes = 127.8MiB'],
    action: 'rollback Helm rev 18',
    conf: '96%',
  },
];

/* ---- Hero Lory: full-box pixel mascot that sheds water-like pixel droplets ----
   Hovering releases pixels taken from Lory's actual body colors; each droplet
   wobbles up like water, then falls with a lateral sway that follows the mouse's
   horizontal position as it sweeps across the stage. */
const FOUNTAIN_LOGOS = ORBITAL_LOGOS;

const LORY_SPRITE_W = 16;
const LORY_SPRITE_H = 15;
// Cells that make up Lory's body (not background) — these are the colors droplets borrow.
const LORY_DROPLET_COLORS: string[] = (() => {
  const rows = buildSpriteRows(0, 0, false);
  const seen = new Set<string>();
  const palette = MOOD_PALETTE.ready;
  for (const row of rows) {
    for (const ch of row) {
      const c = ch === '.' ? null : ch === 'W' || ch === 'E' ? palette.outline : ch === 'P' ? palette.pupil : palette.body;
      if (c) seen.add(c);
    }
  }
  return [...seen];
})();

interface Droplet {
  id: number;
  x: number; // spawn x as % of stage width
  y: number; // spawn y as % of stage height (on Lory's body)
  size: number;
  color: string;
  sway: number; // px lateral sway amplitude while rising
  delay: number;
}

/* Deterministic 0..1 pseudo-random for static decoration (sparkles). */
function seededSpark(seed: number) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function HeroLoryFountain({ onOpenConnectors }: { onOpenConnectors: () => void }) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [droplets, setDroplets] = useState<Droplet[]>([]);
  const [hovered, setHovered] = useState(false);
  const nextId = useRef(0);
  const mousePct = useRef(50); // mouse x across the stage, drives fall sway

  // Sweep-driven emission: every ~90ms while the pointer is over the stage, shed a
  // droplet from a random spot on Lory's body. Droplets clean themselves up after
  // their animation ends (onAnimationEnd), so the list never grows unbounded.
  useEffect(() => {
    if (!hovered) return;
    const timer = setInterval(() => {
      const bodySpot = LORY_BODY_SPOTS[Math.floor(Math.random() * LORY_BODY_SPOTS.length)];
      const d: Droplet = {
        id: nextId.current++,
        x: bodySpot.x + (Math.random() * 8 - 4),
        y: bodySpot.y + (Math.random() * 6 - 3),
        size: 3 + Math.round(Math.random() * 3),
        color: LORY_DROPLET_COLORS[Math.floor(Math.random() * LORY_DROPLET_COLORS.length)],
        sway: 14 + Math.random() * 26,
        delay: 0,
      };
      setDroplets((prev) => [...prev.slice(-40), d]);
    }, 90);
    return () => clearInterval(timer);
  }, [hovered]);

  const handleMove = (e: React.MouseEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect) mousePct.current = ((e.clientX - rect.left) / rect.width) * 100;
  };

  const removeDroplet = (id: number) => setDroplets((prev) => prev.filter((d) => d.id !== id));

  return (
    <div className="relative rounded-[14px] border border-[#23252a] bg-[#040407] p-4 sm:p-5">
      {/* Tool connection targets across the top */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {FOUNTAIN_LOGOS.slice(0, 6).map((logo, i) => (
          <div
            key={logo.id}
            className={`flex h-10 w-10 items-center justify-center rounded-[9px] border bg-[#0f1011] p-1.5 transition-all duration-500 ${
              hovered ? 'scale-105 border-[#5e6ad2]/70 shadow-[0_0_16px_rgba(94,106,210,0.35)]' : 'border-[#23252a]'
            }`}
            style={{ transitionDelay: `${i * 90}ms` }}
            title={logo.label}
          >
            <div className="flex h-full w-full items-center justify-center rounded-[5px] bg-white p-0.5">
              <img src={logo.logo} alt={logo.label} className="h-full w-full object-contain" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 text-center text-[10px] text-[#62666d]">
        {hovered ? 'pixels rising like water — move across to sweep them' : 'hover Lory — her pixels rise and fall'}
      </div>

      {/* Full-box stage: Lory fills it; droplets rise, wobble, fall with the mouse sway */}
      <div
        ref={stageRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setDroplets([]);
        }}
        onMouseMove={handleMove}
        className="relative mt-2 h-[300px] w-full overflow-hidden rounded-[12px] border border-[#141516] bg-[#040407] sm:h-[340px]"
      >
        {/* Lory: fills the entire box */}
        <button
          onClick={onOpenConnectors}
          title="Lory watches your connected tools — click to open Connectors"
          aria-label="Lory — open Connectors"
          className="absolute inset-0 flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#5e69d1]/50"
        >
          <LoryFullBox hovered={hovered} />
        </button>

        {/* water-like droplets */}
        {droplets.map((d) => (
          <span
            key={d.id}
            onAnimationEnd={() => removeDroplet(d.id)}
            className="lory-droplet"
            style={{
              left: `${d.x}%`,
              top: `${d.y}%`,
              width: d.size,
              height: d.size,
              background: d.color,
              ['--sway' as string]: `${((mousePct.current - 50) / 50) * d.sway}px`,
              ['--rise' as string]: `${-(60 + d.sway * 2)}px`,
            }}
          />
        ))}

        {/* landing pad */}
        <div className="absolute bottom-1 left-1/2 h-[3px] w-32 -translate-x-1/2 rounded-full bg-gradient-to-r from-transparent via-[#5e6ad2]/40 to-transparent" />
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] text-[#62666d]">
        <span className="font-mono tracking-wider">LORY · SENTINEL</span>
        <span className="inline-flex items-center gap-1 text-[#27a644]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#27a644]" />
          watching {FOUNTAIN_LOGOS.length} tools
        </span>
      </div>
    </div>
  );
}

/* Lory rendered big, filling the box: a 16x15 sprite scaled up with crisp edges.
   Pupils track the cursor and she blinks like the matrix version. */
function LoryFullBox({ hovered }: { hovered: boolean }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [gaze, setGaze] = useState<{ dx: -1 | 0 | 1; dy: -1 | 0 | 1; blink: boolean }>({ dx: 0, dy: 0, blink: false });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const vx = e.clientX - (rect.left + rect.width / 2);
      const vy = e.clientY - (rect.top + rect.height / 2);
      const dx: -1 | 0 | 1 = vx > 120 ? 1 : vx < -120 ? -1 : 0;
      const dy: -1 | 0 | 1 = vy > 120 ? 1 : vy < -120 ? -1 : 0;
      setGaze((p) => (p.dx === dx && p.dy === dy ? p : { ...p, dx, dy }));
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    let blinkTimer: ReturnType<typeof setTimeout>;
    const scheduleBlink = () => {
      blinkTimer = setTimeout(() => {
        setGaze((p) => ({ ...p, blink: true }));
        setTimeout(() => setGaze((p) => ({ ...p, blink: false })), 140);
        scheduleBlink();
      }, 2600 + Math.random() * 3000);
    };
    scheduleBlink();
    return () => {
      window.removeEventListener('mousemove', onMove);
      clearTimeout(blinkTimer);
    };
  }, []);

  const rows = useMemo(() => buildSpriteRows(gaze.dx, gaze.dy, gaze.blink), [gaze]);
  const palette = MOOD_PALETTE.ready;
  // Pixelated like the original matrix Lory: every sprite cell drawn with a dark
  // gap (inset rect) so the pixel grid reads clearly at any size, plus the
  // background shimmer sparkles behind her.
  const VB_W = 100;
  const VB_H = (100 * LORY_SPRITE_H) / LORY_SPRITE_W;
  const cellX = VB_W / LORY_SPRITE_W;
  const cellY = VB_H / LORY_SPRITE_H;
  const gap = Math.min(cellX, cellY) * 0.14;

  const sparkles = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        x: seededSpark(i * 7 + 1),
        y: seededSpark(i * 13 + 5),
        s: 0.35 + seededSpark(i * 3 + 2) * 0.5,
      })),
    [],
  );

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      className={`h-full w-full transition duration-300 ${hovered ? 'scale-[1.03]' : ''}`}
    >
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="h-full w-full" shapeRendering="crispEdges" preserveAspectRatio="xMidYMid meet">
        {/* dark matrix background */}
        <rect width={VB_W} height={VB_H} fill="#040406" />
        {/* background shimmer sparkles */}
        {sparkles.map((sp, i) => (
          <rect
            key={`sp-${i}`}
            x={sp.x * VB_W}
            y={sp.y * VB_H}
            width={cellX * sp.s}
            height={cellY * sp.s}
            fill={palette.body}
            opacity={0.16}
          />
        ))}
        {rows.map((row, y) =>
          row.split('').map((ch, x) => {
            if (ch === '.') return null;
            const fill = ch === 'W' || ch === 'E' ? palette.outline : ch === 'P' ? palette.pupil : palette.body;
            return (
              <rect
                key={`${x}-${y}`}
                x={x * cellX + gap / 2}
                y={y * cellY + gap / 2}
                width={cellX - gap}
                height={cellY - gap}
                fill={fill}
              />
            );
          }),
        )}
      </svg>
    </button>
  );
}

/* Percentage positions on Lory's body (sprite coords → % of the box) used as
   droplet spawn points. Sampled across head, torso and feet. */
const LORY_BODY_SPOTS: { x: number; y: number }[] = [
  { x: 38, y: 22 }, { x: 50, y: 18 }, { x: 62, y: 22 }, // head
  { x: 32, y: 40 }, { x: 50, y: 36 }, { x: 68, y: 40 }, // upper body
  { x: 28, y: 58 }, { x: 50, y: 55 }, { x: 72, y: 58 }, // mid body
  { x: 34, y: 78 }, { x: 50, y: 82 }, { x: 66, y: 78 }, // feet
];

const LOOP_STEPS = [
  { icon: AlertTriangle, label: 'Alert fires', sub: 'any source', color: '#f43f5e' },
  { icon: GitCommit, label: 'Investigate', sub: 'what_changed → verify', color: '#5e6ad2' },
  { icon: GitPullRequest, label: 'KB PR opened', sub: 'drafted for review', color: '#828fff' },
  { icon: Check, label: 'Human merges', sub: 'your judgment', color: '#27a644' },
  { icon: Zap, label: 'Instant recall', sub: 're-checked, not replayed', color: '#27a644' },
] as const;

export function LandingPage({
  state,
  incidents,
  connectors,
  mcpServers,
  evalReport,
  busy,
  onQuickConnect,
  onOpenWizard,
  onEnterWorkbench,
}: Props) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [heroIdx, setHeroIdx] = useState(0);
  const [artifactTab, setArtifactTab] = useState<'view' | 'edit' | 'history'>('view');
  const [quickTarget, setQuickTarget] = useState<ConnectorView | null>(null);
  const [quickAccount, setQuickAccount] = useState('production');
  const [quickEndpoint, setQuickEndpoint] = useState('');

  const installCmd = 'lore workbench --addr 127.0.0.1:8080';
  const totalTools = mcpServers.reduce((acc, s) => acc + s.tools.length, 0) + 6;
  const runloreAcc = evalReport ? `${Math.round(evalReport.runlore_accuracy * 100)}%` : '100%';
  const baselineAcc = evalReport ? `${Math.round(evalReport.baseline_accuracy * 100)}%` : '8%';
  const groundingPct = evalReport ? `${Math.round(evalReport.runlore_avg_grounding * 100)}%` : '100%';

  const connMap = new Map(connectors.map((c) => [c.id, c]));
  const logoConnectors = connectors.filter((c) => Boolean(c.icon_path));
  const half = Math.ceil(logoConnectors.length / 2);
  const rowA = logoConnectors.slice(0, half);
  const rowB = logoConnectors.slice(half);
  const connectedCount = connectors.filter((c) => c.status === 'connected').length;
  const activeHero = HERO_SCENARIOS[heroIdx];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(installCmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1600);
  };

  const openQuickModal = (id: string) => {
    const found = connMap.get(id);
    if (!found) {
      onEnterWorkbench('mcp');
      return;
    }
    setQuickTarget(found);
    setQuickAccount(found.account_label || 'production');
    setQuickEndpoint(found.endpoint || '');
  };

  return (
    <div className="min-h-screen bg-[#010102] text-[#f7f8f8]">
      {/* Sticky Linear Top Nav */}
      <header className="sticky top-0 z-40 h-14 border-b border-[#23252a] bg-[#010102]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1080px] items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#23252a] bg-[#0f1011]">
              <RunLoreMascotIcon mood="ready" size={18} trackMouse />
            </div>
            <span className="text-sm font-semibold tracking-[-0.02em] text-[#f7f8f8]">Fulcrum</span>
          </div>

          <nav className="hidden items-center gap-7 text-[13px] text-[#8a8f98] md:flex">
            <a href="#security" className="transition hover:text-[#f7f8f8]">
              Architecture
            </a>
            <a href="#features" className="transition hover:text-[#f7f8f8]">
              Features
            </a>
            <a href="#learning" className="transition hover:text-[#f7f8f8]">
              Self-improving
            </a>
            <a href="#slack-sre" className="transition hover:text-[#f7f8f8]">
              Slack
            </a>
            <a href="#connectors" className="transition hover:text-[#f7f8f8]">
              Connectors
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button onClick={onOpenWizard} className="linear-btn-secondary px-3 py-1.5 text-xs">
              Setup Wizard
            </button>
            <button
              onClick={() => onEnterWorkbench('dashboard')}
              className="linear-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
            >
              Open Fulcrum
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1080px] px-6 pb-24 pt-12">
        {/* 1. HERO: headline left, Lory right with hover pixel-fountain into connected tools */}
        <section className="grid items-center gap-8 lg:grid-cols-12">
          <div className="text-center lg:col-span-7 lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#23252a] bg-[#0f1011] px-3 py-1 text-[11px] font-medium tracking-[0.04em] text-[#d0d6e0]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#27a644]" />
              AI SRE CONTROL PLANE · GEMINI + COMPOSIO
            </div>

            <h1 className="mt-5 text-[44px] font-semibold leading-[1.03] tracking-[-0.035em] text-[#f7f8f8] sm:text-[60px]">
              Debug outages in seconds.
            </h1>

            <p className="mx-auto mt-3 max-w-xl text-[16px] leading-[1.55] text-[#8a8f98] lg:mx-0">
              Fulcrum traces what changed, verifies every telemetry claim, and gates fixes behind human approval.
            </p>

            <div className="mx-auto mt-6 grid max-w-2xl gap-2.5 sm:grid-cols-3 lg:mx-0">
              {[
                { v: 'Seconds', l: 'to a root cause while your team sleeps', c: '#5e6ad2' },
                { v: '~7%', l: 'of the cost the second time it sees a failure', c: '#27a644' },
                { v: 'Zero', l: 'changes without a human approving them', c: '#828fff' },
              ].map((s) => (
                <div key={s.l} className="linear-inset px-4 py-3 text-left">
                  <div className="text-lg font-semibold" style={{ color: s.c }}>{s.v}</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[#8a8f98]">{s.l}</div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <button
                onClick={onOpenWizard}
                className="linear-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
              >
                <Play className="h-4 w-4" />
                Guided Setup ({connectedCount} Ready)
              </button>
              <button
                onClick={() => onEnterWorkbench('dashboard')}
                className="linear-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
              >
                Open SRE Chat
              </button>
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-2 rounded-[8px] border border-[#23252a] bg-[#0f1011] px-3 py-2.5 font-mono text-xs text-[#8a8f98] transition hover:border-[#34343a] hover:text-[#d0d6e0]"
              >
                <span className="text-[#5e6ad2]">$</span>
                <span>{installCmd}</span>
                {copiedCmd ? <Check className="h-3 w-3 text-[#27a644]" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[11px] text-[#62666d] lg:justify-start">
              {['Read-only by default', 'Zero unapproved mutations', 'Hash-chained audit trail', 'Your models · your cluster'].map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 text-[#27a644]" />
                  {t}
                </span>
              ))}
            </div>
          </div>

          {/* RIGHT: Lory fills the box; hover sheds water-like pixels that follow the mouse */}
          <div className="lg:col-span-5">
            <HeroLoryFountain onOpenConnectors={() => onEnterWorkbench('mcp')} />
          </div>
        </section>

        {/* LIVE INVESTIGATION PREVIEW (Lory now lives in the hero above) */}
        <section className="mt-10">
          <div className="linear-panel-lg p-5 sm:p-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#8a8f98]">01 · FEW, BUT FLAWLESS</span>
                <span className="inline-flex items-center gap-1 text-[#27a644]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#27a644]" />
                  {state?.gemini_configured ? state.gemini_model : 'sentinel active'}
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-[8px] border border-[#23252a] bg-[#010102] p-0.5 text-[11px]">
                    {HERO_SCENARIOS.map((sc, idx) => (
                      <button
                        key={sc.id}
                        onClick={() => setHeroIdx(idx)}
                        className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                          heroIdx === idx ? 'bg-[#18191a] text-[#f7f8f8]' : 'text-[#8a8f98] hover:text-[#d0d6e0]'
                        }`}
                      >
                        {sc.tab}
                      </button>
                    ))}
                  </div>
                  <span className="rounded-full bg-[#27a644]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#27a644]">
                    Verified {activeHero.conf}
                  </span>
                </div>

                <div className="rounded-[10px] border border-[#23252a] bg-[#010102] p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-[#828fff]">{activeHero.alert}</span>
                    <span className="font-mono text-[11px] text-[#62666d]">what_changed → verify</span>
                  </div>
                  <div className="mt-2.5 rounded-[6px] border border-[#5e6ad2]/30 bg-[#5e6ad2]/10 px-3 py-2 font-mono text-xs text-[#f7f8f8]">
                    {activeHero.change}
                  </div>
                  <div className="mt-2.5 space-y-1.5 font-mono text-[11px]">
                    {activeHero.evidence.map((ev, i) => (
                      <div key={ev} className="flex items-center justify-between rounded bg-[#0f1011] px-2.5 py-1.5 text-[#d0d6e0]">
                        <span>[{i}] {ev}</span>
                        <span className="text-[#27a644]">TRACED</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[#23252a] pt-3">
                    <span className="font-mono text-[11px] text-[#8a8f98]">Action: {activeHero.action}</span>
                    <button
                      onClick={() => onEnterWorkbench('faults')}
                      className="linear-btn-primary px-3 py-1 text-[11px]"
                    >
                      Run in Workbench →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. INFINITE SCROLLING OFFICIAL LOGOS MARQUEE (Click any connector!) */}
        <section id="connectors" className="mt-16">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-[#8a8f98]">
              1-Click Integrations · <span className="text-[#f7f8f8]">{connectors.length} supported tools</span>
            </div>
            <button onClick={() => onEnterWorkbench('mcp')} className="text-xs font-medium text-[#5e6ad2] hover:text-[#828fff]">
              Open All Connectors →
            </button>
          </div>

          <div className="marquee-mask marquee-group space-y-4 overflow-hidden py-1">
            {/* Row 1: Smooth infinite scroll left */}
            <div className="animate-marquee-left gap-4">
              {[...rowA, ...rowA].map((c, idx) => {
                const isConnected = c.status === 'connected';
                return (
                  <button
                    key={`${c.id}-a-${idx}`}
                    onClick={() => openQuickModal(c.id)}
                    className={`flex shrink-0 items-center gap-3 rounded-[10px] border px-5 py-3.5 transition ${
                      isConnected
                        ? 'border-[#27a644]/40 bg-[#0f1011]'
                        : 'border-[#23252a] bg-[#0f1011] hover:border-[#5e6ad2]'
                    }`}
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-white p-1.5">
                      {c.icon_path && <img src={c.icon_path} alt={c.name} className="h-full w-full object-contain" />}
                    </div>
                    <span className="whitespace-nowrap text-sm font-medium text-[#f7f8f8]">{c.name}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-[#27a644]' : 'bg-[#34343a]'}`} />
                  </button>
                );
              })}
            </div>

            {/* Row 2: Smooth infinite scroll right */}
            <div className="animate-marquee-right gap-4">
              {[...rowB, ...rowB].map((c, idx) => {
                const isConnected = c.status === 'connected';
                return (
                  <button
                    key={`${c.id}-b-${idx}`}
                    onClick={() => openQuickModal(c.id)}
                    className={`flex shrink-0 items-center gap-3 rounded-[10px] border px-5 py-3.5 transition ${
                      isConnected
                        ? 'border-[#27a644]/40 bg-[#0f1011]'
                        : 'border-[#23252a] bg-[#0f1011] hover:border-[#5e6ad2]'
                    }`}
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-white p-1.5">
                      {c.icon_path && <img src={c.icon_path} alt={c.name} className="h-full w-full object-contain" />}
                    </div>
                    <span className="whitespace-nowrap text-sm font-medium text-[#f7f8f8]">{c.name}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-[#27a644]' : 'bg-[#34343a]'}`} />
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. UPGRADED ANIMATED BENTO ARCHITECTURE CARDS */}
        <section id="security" className="mt-16 grid gap-6 lg:grid-cols-2">
          {/* Left: High-Contrast Animated Policy Firewall Flow */}
          <div className="linear-panel-lg flex flex-col justify-between p-6">
            <div>
              <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-[#f7f8f8]">Sandboxed by default</h3>
              <p className="mt-1 text-xs text-[#8a8f98]">
                Read-only probes, server-side secrets, and explicit human approval.
              </p>
            </div>

            <div className="mt-5 rounded-[12px] border border-[#23252a] bg-[#040407] p-5">
              <div className="relative grid grid-cols-12 items-center gap-2">
                <div className="col-span-4 rounded-[10px] border border-dashed border-[#5e6ad2]/60 bg-[#0f1011] p-2.5">
                  <div className="mb-2 text-center font-mono text-[10px] text-[#8a8f98]">agent loops</div>
                  <div className="space-y-1.5">
                    {['session-1', 'session-2', 'verify-pass'].map((s, idx) => (
                      <div
                        key={s}
                        className="flex items-center gap-2 rounded-[6px] border border-[#23252a] bg-[#141516] px-2.5 py-1.5 font-mono text-[10px] text-[#d0d6e0]"
                      >
                        <span
                          className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#27a644]"
                          style={{ animationDelay: `${idx * 300}ms` }}
                        />
                        {s}
                      </div>
                    ))}
                  </div>
                </div>

                {/* High-Visibility Animated SVG Flows */}
                <div className="col-span-3 flex items-center justify-center">
                  <svg viewBox="0 0 110 144" className="h-36 w-full overflow-visible">
                    <defs>
                      <path id="f-allow-1" d="M 0 26 C 28 26, 36 16, 110 16" />
                      <path id="f-allow-2" d="M 0 72 C 30 72, 42 54, 110 54" />
                      <path id="f-block-1" d="M 0 72 C 22 72, 30 92, 46 92" />
                      <path id="f-block-2" d="M 0 118 C 22 118, 30 128, 46 128" />
                    </defs>

                    {/* Visible glowing circuit tracks */}
                    <path d="M 0 26 C 28 26, 36 16, 110 16" fill="none" stroke="#27a644" strokeOpacity="0.35" strokeWidth="1.75" strokeDasharray="5 5" className="animate-dash-flow" />
                    <path d="M 0 72 C 30 72, 42 54, 110 54" fill="none" stroke="#27a644" strokeOpacity="0.35" strokeWidth="1.75" strokeDasharray="5 5" className="animate-dash-flow" />
                    <path d="M 0 72 C 22 72, 30 92, 110 92" fill="none" stroke="#f43f5e" strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="3 4" />
                    <path d="M 0 118 C 22 118, 30 128, 110 128" fill="none" stroke="#f43f5e" strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="3 4" />

                    {/* Glowing Green Packets */}
                    <g>
                      <circle r="6" fill="#27a644" fillOpacity="0.28">
                        <animateMotion dur="1.7s" repeatCount="indefinite"><mpath href="#f-allow-1" /></animateMotion>
                      </circle>
                      <circle r="3" fill="#4ade80">
                        <animateMotion dur="1.7s" repeatCount="indefinite"><mpath href="#f-allow-1" /></animateMotion>
                      </circle>
                    </g>
                    <g>
                      <circle r="6" fill="#27a644" fillOpacity="0.28">
                        <animateMotion dur="2.1s" begin="0.7s" repeatCount="indefinite"><mpath href="#f-allow-2" /></animateMotion>
                      </circle>
                      <circle r="3" fill="#4ade80">
                        <animateMotion dur="2.1s" begin="0.7s" repeatCount="indefinite"><mpath href="#f-allow-2" /></animateMotion>
                      </circle>
                    </g>

                    {/* Blocked Red Packets hitting Policy Wall */}
                    <g>
                      <circle r="5" fill="#f43f5e" fillOpacity="0.3">
                        <animateMotion dur="1.4s" begin="0.2s" repeatCount="indefinite"><mpath href="#f-block-1" /></animateMotion>
                      </circle>
                      <circle r="2.6" fill="#fb7185">
                        <animateMotion dur="1.4s" begin="0.2s" repeatCount="indefinite"><mpath href="#f-block-1" /></animateMotion>
                      </circle>
                    </g>
                    <g>
                      <circle r="5" fill="#f43f5e" fillOpacity="0.3">
                        <animateMotion dur="1.8s" begin="0.9s" repeatCount="indefinite"><mpath href="#f-block-2" /></animateMotion>
                      </circle>
                      <circle r="2.6" fill="#fb7185">
                        <animateMotion dur="1.8s" begin="0.9s" repeatCount="indefinite"><mpath href="#f-block-2" /></animateMotion>
                      </circle>
                    </g>

                    {/* Gateway Barrier */}
                    <rect x="44" y="6" width="24" height="132" rx="8" fill="#141516" stroke="#5e6ad2" strokeOpacity="0.55" strokeWidth="1.2" />
                    <text
                      x="56"
                      y="72"
                      fill="#f7f8f8"
                      fontSize="7"
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="middle"
                      transform="rotate(-90 56 72)"
                    >
                      policy gateway
                    </text>
                  </svg>
                </div>

                <div className="col-span-5 space-y-2">
                  {[
                    { label: 'gitops.what_changed', ok: true },
                    { label: 'human.approve_revert', ok: true },
                    { label: 'kube-system.mutate', ok: false },
                    { label: '169.254.169.254', ok: false },
                  ].map((ep) => (
                    <div
                      key={ep.label}
                      className={`flex items-center gap-2 rounded-[6px] border px-2.5 py-1.5 font-mono text-[10px] ${
                        ep.ok ? 'border-[#27a644]/35 bg-[#0f1011]' : 'border-[#23252a] bg-[#0f1011]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          ep.ok ? 'animate-pulse bg-[#27a644]' : 'bg-rose-500'
                        }`}
                      />
                      <span className={ep.ok ? 'text-[#d0d6e0]' : 'text-[#62666d] line-through'}>{ep.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Glowing Animated MCP Constellation Ring */}
          <div className="linear-panel-lg flex flex-col justify-between p-6">
            <div>
              <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-[#f7f8f8]">
                Uses the tools you already have
              </h3>
              <p className="mt-1 text-xs text-[#8a8f98]">
                Click any logo to connect via Composio or MCP ({totalTools} tools ready).
              </p>
            </div>

            <div className="mt-5 rounded-[12px] border border-[#23252a] bg-[#040407] p-5">
              <div className="relative mx-auto h-[290px] max-w-[380px]">
                <svg viewBox="0 0 360 230" className="absolute inset-0 h-full w-full">
                  <ellipse
                    cx="180"
                    cy="115"
                    rx="132"
                    ry="91"
                    fill="none"
                    stroke="#34343a"
                    strokeWidth="1.2"
                    strokeDasharray="6 6"
                    className="animate-spin-slow"
                  />
                  <ellipse
                    cx="180"
                    cy="115"
                    rx="78"
                    ry="54"
                    fill="none"
                    stroke="#5e6ad2"
                    strokeOpacity="0.45"
                    strokeWidth="1.2"
                    strokeDasharray="16 12"
                    className="animate-spin-reverse"
                  />

                  {ORBITAL_LOGOS.map((node, i) => (
                    <g key={node.label}>
                      <line
                        x1="180"
                        y1="115"
                        x2={node.x}
                        y2={node.y}
                        stroke="#5e6ad2"
                        strokeOpacity="0.28"
                        strokeWidth="1.2"
                        strokeDasharray="4 4"
                        className="animate-dash-flow"
                      />
                      <circle r="6" fill={node.color} fillOpacity="0.25">
                        <animateMotion
                          dur={node.dur}
                          begin={`${i * 0.22}s`}
                          repeatCount="indefinite"
                          path={`M ${node.x} ${node.y} L 180 115 L ${node.x} ${node.y}`}
                        />
                      </circle>
                      <circle r="3" fill={node.color}>
                        <animateMotion
                          dur={node.dur}
                          begin={`${i * 0.22}s`}
                          repeatCount="indefinite"
                          path={`M ${node.x} ${node.y} L 180 115 L ${node.x} ${node.y}`}
                        />
                      </circle>
                    </g>
                  ))}
                </svg>

                <button
                  onClick={() => onEnterWorkbench('mcp')}
                  title="Open Connectors & MCP"
                  className="absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[12px] border border-[#5e6ad2]/80 bg-[#0f1011] shadow-[0_0_28px_rgba(94,106,210,0.4)] transition hover:scale-105 hover:border-[#828fff]"
                >
                  <RunLoreMascotIcon mood="investigating" size={30} trackMouse />
                </button>

                {ORBITAL_LOGOS.map((node) => {
                  const isConnected = connMap.get(node.id)?.status === 'connected';
                  return (
                    <button
                      key={node.label}
                      onClick={() => openQuickModal(node.id)}
                      style={{ left: `${(node.x / 360) * 100}%`, top: `${(node.y / 230) * 100}%` }}
                      title={`Click to connect ${node.label}`}
                      className={`group absolute z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[12px] border bg-[#141516] p-2 shadow-md transition hover:scale-110 ${
                        isConnected ? 'border-[#27a644] ring-2 ring-[#27a644]/30' : 'border-[#34343a] hover:border-[#5e6ad2]'
                      }`}
                    >
                      <div className="flex h-full w-full items-center justify-center rounded-[6px] bg-white p-1">
                        <img src={node.logo} alt={node.label} className="h-full w-full object-contain" />
                      </div>
                      {isConnected && (
                        <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-[#010102] bg-[#27a644]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. CORE CAPABILITIES FEATURE BENTO (Clean Visual Mini-Cards!) */}
        <section id="features" className="mt-20">
          <div className="mb-6 text-center">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5e6ad2]">Features</div>
            <h2 className="mt-1.5 text-[30px] font-semibold tracking-[-0.025em] text-[#f7f8f8]">
              Built for incident accuracy
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {/* Feature 1: GitOps Diff First */}
            <div className="linear-panel flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
                  <GitCommit className="h-4 w-4 text-[#5e6ad2]" />
                  Change-Aware Localization
                </div>
                <p className="mt-1.5 text-xs text-[#8a8f98]">
                  Correlates commits &amp; ConfigMaps before scanning noisy pod logs.
                </p>
              </div>
              <pre className="mt-4 rounded-[8px] border border-[#23252a] bg-[#010102] p-3 font-mono text-[10px] leading-relaxed">
                <span className="text-[#62666d]">deploy/checkout.yaml</span>
                {'\n'}
                <span className="text-rose-400">- timeout_ms: 2500</span>
                {'\n'}
                <span className="text-[#27a644]">+ timeout_ms: 120</span>
              </pre>
            </div>

            {/* Feature 2: Adversarial Verify */}
            <div className="linear-panel flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
                  <ShieldCheck className="h-4 w-4 text-[#27a644]" />
                  Adversarial Evidence Audit
                </div>
                <p className="mt-1.5 text-xs text-[#8a8f98]">
                  Second pass checks every citation and isolates missing telemetry gaps.
                </p>
              </div>
              <div className="mt-4 space-y-1.5 rounded-[8px] border border-[#23252a] bg-[#010102] p-3 font-mono text-[10px]">
                <div className="flex justify-between text-[#d0d6e0]">
                  <span>[0] pod_status</span>
                  <span className="text-[#27a644]">TRACED</span>
                </div>
                <div className="flex justify-between text-[#d0d6e0]">
                  <span>[1] query_logs</span>
                  <span className="text-amber-300">DATA_GAP (503)</span>
                </div>
              </div>
            </div>

            {/* Feature 3: Composio Managed Auth */}
            <div className="linear-panel flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
                  <Sparkles className="h-4 w-4 text-[#828fff]" />
                  Composio Managed OAuth
                </div>
                <p className="mt-1.5 text-xs text-[#8a8f98]">
                  One-click OAuth for Slack, GitHub, PagerDuty, Jira, Datadog &amp; GCP Logs.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5 rounded-[8px] border border-[#23252a] bg-[#010102] p-3">
                {['Slack', 'GitHub', 'PagerDuty', 'Datadog', 'GCP Logs'].map((slug) => (
                  <span key={slug} className="rounded bg-[#141516] px-2 py-0.5 text-[10px] text-[#d0d6e0]">
                    {slug}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4.5 THE LEARNING LOOP: investigate once → PR → merge → instant recall (animated) */}
        <section id="learning" className="mt-20">
          <div className="mb-6 text-center">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5e6ad2]">The Learning Loop</div>
            <h2 className="mt-1.5 text-[30px] font-semibold tracking-[-0.025em] text-[#f7f8f8]">
              Investigate once. Answer from memory next time.
            </h2>
            <p className="mx-auto mt-1.5 max-w-xl text-sm text-[#8a8f98]">
              No two platforms fail the same way. Every resolved incident becomes a reviewed entry in a
              knowledge catalog you own, powered by the{' '}
              <a href="https://github.com/Smana/runlore" target="_blank" rel="noreferrer" className="text-[#828fff] underline-offset-2 hover:underline">
                RunLore
              </a>{' '}
              engine.
            </p>
          </div>

          <div className="linear-panel-lg p-6 sm:p-8">
            {/* Animated 5-step cycle */}
            <div className="rounded-[12px] border border-[#23252a] bg-[#040407] p-5">
              <div className="grid items-start gap-3 sm:grid-cols-5">
                {LOOP_STEPS.map((step) => (
                  <div key={step.label} className="flex flex-col items-center gap-1.5 text-center">
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-[10px] border bg-[#0f1011]"
                      style={{ borderColor: `${step.color}55`, boxShadow: `0 0 18px ${step.color}22` }}
                    >
                      <step.icon className="h-5 w-5" style={{ color: step.color }} />
                    </div>
                    <div className="text-[11px] font-semibold text-[#f7f8f8]">{step.label}</div>
                    <div className="text-[10px] text-[#62666d]">{step.sub}</div>
                  </div>
                ))}
              </div>

              {/* Flowing line + loop-back arc with animated packet */}
              <svg viewBox="0 0 900 64" className="mt-2 h-16 w-full" aria-hidden="true">
                <defs>
                  <path id="rl-loop-path" d="M 856 14 C 884 56, 680 60, 450 60 C 220 60, 44 40, 44 16" />
                </defs>
                <path
                  d="M 24 14 C 250 14, 640 14, 876 14"
                  fill="none" stroke="#5e6ad2" strokeOpacity="0.3" strokeWidth="1.5" strokeDasharray="5 5"
                  className="animate-dash-flow"
                />
                <path
                  d="M 856 14 C 884 56, 680 60, 450 60 C 220 60, 44 40, 44 16"
                  fill="none" stroke="#27a644" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="4 6"
                />
                <circle r="5" fill="#27a644" fillOpacity="0.28">
                  <animateMotion dur="3.2s" repeatCount="indefinite"><mpath href="#rl-loop-path" /></animateMotion>
                </circle>
                <circle r="2.5" fill="#4ade80">
                  <animateMotion dur="3.2s" repeatCount="indefinite"><mpath href="#rl-loop-path" /></animateMotion>
                </circle>
                <text x="450" y="50" fill="#27a644" fontSize="11" fontFamily="JetBrains Mono, monospace" textAnchor="middle" opacity="0.85">
                  merged entry → compound memory
                </text>
              </svg>
            </div>

            {/* The economics: investigate vs recall */}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="linear-inset p-4">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#8a8f98]">First time · full investigation</div>
                <div className="mt-1 text-xl font-semibold text-[#f7f8f8]">
                  6 model calls <span className="text-sm font-normal text-[#8a8f98]">· 79,471 tokens</span>
                </div>
                <p className="mt-1 text-[11px] text-[#62666d]">Confidence-scored root cause, evidence trail, and a PR to remember it by.</p>
              </div>
              <div className="linear-inset p-4" style={{ borderColor: '#27a64455' }}>
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#27a644]">Next time · instant recall</div>
                <div className="mt-1 text-xl font-semibold text-[#f7f8f8]">
                  2 model calls <span className="text-sm font-normal text-[#8a8f98]">· 5,860 tokens</span>
                  <span className="ml-2 rounded bg-[#27a644]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#27a644]">~7% of the cost</span>
                </div>
                <p className="mt-1 text-[11px] text-[#62666d]">
                  Re-checked by an adversarial verify pass. Falls through to a full investigation if it can&rsquo;t confirm.
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-center">
              <button onClick={() => onEnterWorkbench('slack_prs')} className="linear-btn-secondary px-4 py-2 text-xs">
                Review the KB pull request flow →
              </button>
            </div>
          </div>
        </section>

        {/* 5. AURORA SLACK SRE SHOWCASE */}
        <section id="slack-sre" className="mt-20">
          <div className="text-center">
            <h2 className="text-[30px] font-semibold tracking-[-0.03em] text-[#f7f8f8]">An SRE in your Slack</h2>
            <p className="mt-1.5 text-sm text-[#8a8f98]">
              Root cause posted to <code className="text-[#d0d6e0]">#incidents</code>. Mention{' '}
              <code className="text-[#828fff]">@fulcrum</code> for follow-ups.
            </p>
          </div>

          {/* Plain-words story: what the card below means, step by step */}
          <div className="mx-auto mt-5 grid max-w-3xl gap-2.5 sm:grid-cols-3">
            {[
              { n: '1', t: 'An alert fires — at 2 AM', d: 'Nobody is awake. Fulcrum wakes up instead and starts investigating on its own.' },
              { n: '2', t: 'It reads the evidence, then answers here', d: 'Metrics, logs, and the exact Git change — every claim is checked twice before it is posted.' },
              { n: '3', t: 'You stay in control', d: 'The suggested fix is a proposal. A human approves it; nothing is changed automatically.' },
            ].map((s) => (
              <div key={s.n} className="linear-inset p-3.5 text-left">
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#5e6ad2]/15 text-[10px] font-semibold text-[#828fff]">{s.n}</div>
                <div className="mt-1.5 text-xs font-semibold text-[#f7f8f8]">{s.t}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-[#8a8f98]">{s.d}</div>
              </div>
            ))}
          </div>

          <div className="mx-auto mt-5 max-w-3xl">
            <div className="linear-panel-lg overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#23252a] bg-[#141516] px-5 py-3">
                <div className="flex items-center gap-2 text-xs font-medium text-[#f7f8f8]">
                  <img src="/logos/slack.png" alt="Slack" className="h-4 w-4 rounded-sm object-contain" />
                  <span># incidents</span>
                </div>
                <button
                  onClick={() => openQuickModal('slack')}
                  className="text-[11px] font-medium text-[#5e6ad2] hover:text-[#828fff]"
                >
                  Connect Slack →
                </button>
              </div>

              <div className="p-6">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#23252a] bg-[#010102]">
                    <RunLoreMascotIcon mood="ready" size={22} trackMouse />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#f7f8f8]">Fulcrum</span>
                      <span className="rounded-[4px] border border-[#23252a] bg-[#18191a] px-1.5 py-0.5 text-[10px] text-[#8a8f98]">
                        APP
                      </span>
                      <span className="text-[#62666d]">2:14 PM</span>
                    </div>
                    <div className="mt-1 text-sm text-[#d0d6e0]">
                      Root cause found for <span className="text-[#828fff]">checkout-api 5xx spike</span>
                    </div>

                    <div className="mt-3 rounded-[8px] border border-[#23252a] bg-[#0f1011] px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-[4px] bg-rose-500/15 px-1.5 py-0.5 font-medium text-rose-300">Action required</span>
                        <span className="rounded-[4px] bg-[#27a644]/15 px-1.5 py-0.5 font-medium text-[#27a644]">High confidence 80%</span>
                        <span className="text-[#62666d]">Recurrence ×3</span>
                      </div>
                      <div className="mt-2 space-y-1.5 border-l-[3px] border-rose-500 pl-3.5 text-xs text-[#d0d6e0]">
                        <p>
                          <strong className="text-[#f7f8f8]">Cause:</strong>{' '}
                          <code className="rounded bg-[#18191a] px-1.5 py-0.5 text-amber-300">pool_size</code> dropped 50 →
                          10 in <span className="text-[#828fff]">PR #212</span>. Connections exhausted under checkout load.
                        </p>
                        <p>
                          <strong className="text-[#f7f8f8]">Evidence:</strong> 14 log lines, 3 metrics, 1 Git diff · every
                          citation traced through the verify pass.
                        </p>
                        <p>
                          <strong className="text-[#f7f8f8]">Fix:</strong> revert PR #212 · human-gated, never applied for you.
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-[#23252a] pt-2 text-[10px] text-[#62666d]">
                        <span>Cost of this investigation: 6 model calls · 79,471 tokens</span>
                        <span className="text-[#5e6ad2]">Lesson drafted as a PR for you to review →</span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        onClick={() => onEnterWorkbench('slack_prs')}
                        className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#27a644] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2ebf4f]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve Fix
                      </button>
                      <button
                        onClick={() => onEnterWorkbench('slack_prs')}
                        className="linear-btn-secondary px-3 py-1.5 text-xs"
                      >
                        Open Thread
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5.5 GITHUB KB PR SHOWCASE — same story as Slack, told in the forge */}
        <section id="kb-pr">
          <div className="mt-20 text-center">
            <h2 className="text-[30px] font-semibold tracking-[-0.03em] text-[#f7f8f8]">And the knowledge lands as a pull request</h2>
            <p className="mt-1.5 text-sm text-[#8a8f98]">
              Every investigation opens a PR in a Git repo you own. Nothing is learned until{' '}
              <span className="text-[#d0d6e0]">a human reviews and merges it</span>.
            </p>
          </div>

          {/* Plain-words story: why this is the part that makes Fulcrum improve */}
          <div className="mx-auto mt-5 grid max-w-3xl gap-2.5 sm:grid-cols-3">
            {[
              { n: '1', t: 'The lesson is written down', d: 'Each investigation ends as a draft PR: what broke, the verified cause, and the fix that worked.' },
              { n: '2', t: 'A human decides what to keep', d: 'Merge it and the lesson is stored in your own Git repo. Reject it and nothing is learned.' },
              { n: '3', t: 'Next time, it already knows', d: 'The same incident is answered from memory in seconds — about 7% of the cost of a fresh investigation.' },
            ].map((s) => (
              <div key={s.n} className="linear-inset p-3.5 text-left">
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#27a644]/15 text-[10px] font-semibold text-[#27a644]">{s.n}</div>
                <div className="mt-1.5 text-xs font-semibold text-[#f7f8f8]">{s.t}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-[#8a8f98]">{s.d}</div>
              </div>
            ))}
          </div>

          <div className="mx-auto mt-5 max-w-3xl">
            <div className="linear-panel-lg overflow-hidden">
              {/* GitHub-style PR header */}
              <div className="flex items-center justify-between border-b border-[#23252a] bg-[#141516] px-5 py-3">
                <div className="flex items-center gap-2 text-xs text-[#8a8f98]">
                  <img src="/logos/github.svg" alt="GitHub" className="h-4 w-4 object-contain" style={{ filter: 'invert(1)' }} />
                  <span className="font-mono">your-org / sre-knowledge-base</span>
                </div>
                <button
                  onClick={() => openQuickModal('github')}
                  className="text-[11px] font-medium text-[#5e6ad2] hover:text-[#828fff]"
                >
                  Connect GitHub →
                </button>
              </div>

              <div className="p-6">
                <div className="flex items-start gap-2">
                  <GitPullRequest className="mt-0.5 h-5 w-5 shrink-0 text-[#27a644]" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#f7f8f8]">
                      KB entry: checkout-api 5xx spike — <code className="rounded bg-[#18191a] px-1.5 py-0.5 text-amber-300">pool_size</code> regression
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#62666d]">
                      <span className="rounded-[4px] bg-[#27a644]/15 px-1.5 py-0.5 font-medium text-[#27a644]">Open</span>
                      <span><code className="font-mono">fulcrum[bot]</code> opened this · 2:15 PM</span>
                      <span className="rounded-[4px] bg-[#5e6ad2]/15 px-1.5 py-0.5 text-[#828fff]">#127</span>
                    </div>
                  </div>
                </div>

                {/* What the PR body contains */}
                <div className="mt-4 space-y-2 rounded-[8px] border border-[#23252a] bg-[#0f1011] p-4 text-xs text-[#d0d6e0]">
                  <p>
                    <strong className="text-[#f7f8f8]">What happened:</strong>{' '}
                    <code className="rounded bg-[#18191a] px-1.5 py-0.5 text-amber-300">pool_size</code> dropped 50 → 10 in{' '}
                    <span className="text-[#828fff]">PR #212</span>. Connections exhausted under checkout load; 5xx rate 0.1% → 38.4%.
                  </p>
                  <p>
                    <strong className="text-[#f7f8f8]">Verified cause:</strong> the exact Git change between the two versions
                    of your app, confirmed against metrics and logs, then checked again by a second model pass.
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {['Security scan: passed', 'Entry validated ✓', 'Links to evidence attached', 'Trust score: 80%'].map((t) => (
                      <span key={t} className="rounded-[4px] bg-[#27a644]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#27a644]">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Diff preview + files changed */}
                <div className="mt-3 grid gap-3 sm:grid-cols-5">
                  <pre className="overflow-auto rounded-[8px] border border-[#23252a] bg-[#010102] p-3 font-mono text-[10px] leading-relaxed sm:col-span-3">
                    <span className="text-[#62666d]">entries/checkout-api-pool-size.md</span>
                    {'\n'}
                    <span className="text-[#27a644]">+ resource: Deployment/boutique/checkout-api</span>
                    {'\n'}
                    <span className="text-[#27a644]">+ trust_factor: 0.80</span>
                    {'\n'}
                    <span className="text-[#27a644]">+ resolution: revert_pr #212</span>
                    {'\n'}
                    <span className="text-[#27a644]">+ provenance: git diff 4a2c…9f1e</span>
                  </pre>
                  <div className="flex flex-col gap-2 sm:col-span-2">
                    <div className="linear-inset flex items-center justify-between p-2.5 text-[11px]">
                      <span className="text-[#8a8f98]">Files changed</span>
                      <span className="font-mono text-[#f7f8f8]">1 <span className="text-[#27a644]">+34</span></span>
                    </div>
                    <div className="linear-inset flex items-center justify-between p-2.5 text-[11px]">
                      <span className="text-[#8a8f98]">Recall after merge</span>
                      <span className="font-mono text-[#27a644]">~7% cost</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={() => onEnterWorkbench('slack_prs')}
                    className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#27a644] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2ebf4f]"
                  >
                    <GitPullRequest className="h-3.5 w-3.5" />
                    Review &amp; Merge
                  </button>
                  <button
                    onClick={() => onEnterWorkbench('slack_prs')}
                    className="linear-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Open in Workbench
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. AUTONOMOUS ACTIONS + LIVING ARTIFACTS */}
        <section className="mt-20 grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5e6ad2]">Autonomous Actions</div>
            <h2 className="text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#f7f8f8]">
              Autonomous agent sessions
            </h2>
            <p className="text-sm text-[#8a8f98]">
              Background tasks investigate alerts automatically; mutations wait for human approval.
            </p>
            <button onClick={() => onEnterWorkbench('policies')} className="linear-btn-secondary px-3.5 py-2 text-xs">
              Open Actions →
            </button>
          </div>

          <div className="lg:col-span-7">
            <div className="linear-panel-lg overflow-hidden">
              <div className="flex items-center gap-2 border-b border-[#23252a] bg-[#141516] px-4 py-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#27a644]/80" />
                <span className="ml-2 font-mono text-[11px] text-[#62666d]">fulcrum.local/actions</span>
              </div>
              <div className="p-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="linear-inset p-3">
                    <div className="text-[10px] uppercase text-[#8a8f98]">Actions</div>
                    <div className="mt-1 text-xl font-semibold text-[#f7f8f8]">2</div>
                  </div>
                  <div className="linear-inset p-3">
                    <div className="text-[10px] uppercase text-[#27a644]">Active</div>
                    <div className="mt-1 text-xl font-semibold text-[#f7f8f8]">2</div>
                  </div>
                  <div className="linear-inset p-3">
                    <div className="text-[10px] uppercase text-[#8a8f98]">Total Runs</div>
                    <div className="mt-1 text-xl font-semibold text-[#f7f8f8]">{Math.max(29, incidents.length + 24)}</div>
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  <button
                    onClick={() => onEnterWorkbench('policies')}
                    className="linear-inset flex w-full items-center justify-between p-3.5 text-left hover:border-[#5e6ad2]"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
                      <span>Alert Gap Audit</span>
                      <span className="rounded bg-[#5e6ad2]/15 px-1.5 py-0.5 text-[10px] text-[#828fff]">Scheduled</span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-[#27a644]">
                        <CheckCircle2 className="h-3 w-3" /> 6 runs
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#62666d]" />
                  </button>
                  <button
                    onClick={() => onEnterWorkbench('slack_prs')}
                    className="linear-inset flex w-full items-center justify-between p-3.5 text-left hover:border-[#5e6ad2]"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#f7f8f8]">
                      <span>Draft Postmortem &amp; KB PR</span>
                      <span className="rounded bg-[#27a644]/15 px-1.5 py-0.5 text-[10px] text-[#27a644]">On Incident</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#62666d]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-16 grid items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="linear-panel-lg p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23252a] pb-3">
                <div className="font-mono text-xs font-medium text-[#f7f8f8]">payments-svc · Version 4</div>
                <div className="flex items-center gap-1 rounded-[8px] border border-[#23252a] bg-[#010102] p-0.5 text-[11px]">
                  <button
                    onClick={() => setArtifactTab('view')}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 ${
                      artifactTab === 'view' ? 'bg-[#18191a] text-[#f7f8f8]' : 'text-[#8a8f98]'
                    }`}
                  >
                    <Eye className="h-3 w-3" /> View
                  </button>
                  <button
                    onClick={() => setArtifactTab('edit')}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 ${
                      artifactTab === 'edit' ? 'bg-[#18191a] text-[#f7f8f8]' : 'text-[#8a8f98]'
                    }`}
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    onClick={() => setArtifactTab('history')}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 ${
                      artifactTab === 'history' ? 'bg-[#18191a] text-[#f7f8f8]' : 'text-[#8a8f98]'
                    }`}
                  >
                    <History className="h-3 w-3" /> History
                  </button>
                </div>
              </div>

              <div className="mt-3 rounded-[10px] border border-[#23252a] bg-[#010102] p-4 text-xs text-[#8a8f98]">
                {artifactTab === 'view' && (
                  <ul className="space-y-1.5">
                    <li>• <strong className="text-[#f7f8f8]">Added,</strong> p99 latency SLO alert (&gt; 400ms)</li>
                    <li>• <strong className="text-[#f7f8f8]">Added,</strong> Redis pool saturation probe</li>
                    <li>• <strong className="text-[#f7f8f8]">Removed,</strong> stale error alert (PR #388)</li>
                    <li className="pt-2 text-[#27a644]">Coverage: 4 / 4 Golden Signals</li>
                  </ul>
                )}
                {artifactTab === 'edit' && (
                  <pre className="overflow-auto font-mono text-[11px] text-[#d0d6e0]">
{`type: incident
resource: Deployment/boutique/paymentservice
trust_factor: 0.94
resolution: revert_pr #388`}
                  </pre>
                )}
                {artifactTab === 'history' && (
                  <div className="space-y-1.5">
                    <div><span className="font-mono text-[#828fff]">v4</span> — Reconciled p99 + Redis alerts (Today)</div>
                    <div><span className="font-mono text-[#828fff]">v3</span> — Captured @fulcrum Slack notes (Yesterday)</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-6">
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5e6ad2]">Living Runbooks</div>
            <h2 className="text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#f7f8f8]">
              Living documents that stay current
            </h2>
            <p className="text-sm text-[#8a8f98]">
              Resolved incidents update versioned runbooks automatically while preserving human edits.
            </p>
            <div className="flex gap-2">
              <GitCommit className="h-4 w-4 text-[#5e6ad2]" />
              <ShieldCheck className="h-4 w-4 text-[#27a644]" />
              <GitPullRequest className="h-4 w-4 text-[#828fff]" />
            </div>
          </div>
        </section>

        {/* 7. COMPACT BENCHMARK CTA */}
        <section id="benchmarks" className="mt-20">
          <div className="linear-panel-lg flex flex-col items-center justify-between gap-6 p-8 md:flex-row">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5e6ad2]">
                12-Scenario Evaluation
              </div>
              <div className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[#f7f8f8]">
                {runloreAcc} Fulcrum vs. {baselineAcc} raw logs
              </div>
              <div className="mt-1 text-xs text-[#8a8f98]">
                {groundingPct} transcript-verified citations · recurring incidents recalled at ~7% of investigation cost.
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => onEnterWorkbench('eval')} className="linear-btn-secondary px-4 py-2 text-xs">
                View Benchmarks
              </button>
              <button
                onClick={() => onEnterWorkbench('dashboard')}
                className="linear-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm"
              >
                Launch Fulcrum
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Instant 1-Click Quick-Connect Modal */}
      {quickTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="linear-panel w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {quickTarget.icon_path && (
                  <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-white p-1.5">
                    <img src={quickTarget.icon_path} alt={quickTarget.name} className="h-full w-full object-contain" />
                  </div>
                )}
                <div>
                  <h3 className="text-sm font-semibold text-[#f7f8f8]">{quickTarget.name}</h3>
                  <div className="text-[11px] text-[#8a8f98]">{quickTarget.category}</div>
                </div>
              </div>
              <button onClick={() => setQuickTarget(null)} className="text-[#8a8f98] hover:text-[#f7f8f8]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs text-[#8a8f98]">{quickTarget.detail}</p>

            <div className="mt-4 space-y-2.5 text-xs">
              <input
                value={quickAccount}
                onChange={(e) => setQuickAccount(e.target.value)}
                placeholder="Environment label (e.g. production)"
                className="w-full rounded-[8px] border border-[#23252a] bg-[#010102] px-3 py-2 text-[#f7f8f8] focus:border-[#5e6ad2] focus:outline-none"
              />
              <input
                value={quickEndpoint}
                onChange={(e) => setQuickEndpoint(e.target.value)}
                placeholder="Optional endpoint / webhook URL"
                className="w-full rounded-[8px] border border-[#23252a] bg-[#010102] px-3 py-2 text-[#f7f8f8] focus:border-[#5e6ad2] focus:outline-none"
              />
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                onClick={() => {
                  const id = quickTarget.id;
                  setQuickTarget(null);
                  onEnterWorkbench('mcp', id);
                }}
                className="text-xs text-[#8a8f98] hover:text-[#f7f8f8]"
              >
                Open in Workbench →
              </button>
              <div className="flex gap-2">
                {quickTarget.status === 'connected' && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      await onQuickConnect({ id: quickTarget.id, connected: false });
                      setQuickTarget(null);
                    }}
                    className="rounded-[8px] border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300"
                  >
                    Disconnect
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={async () => {
                    await onQuickConnect({
                      id: quickTarget.id,
                      connected: true,
                      account_label: quickAccount,
                      endpoint: quickEndpoint,
                    });
                    setQuickTarget(null);
                  }}
                  className="linear-btn-primary px-4 py-1.5 text-xs"
                >
                  {quickTarget.status === 'connected' ? 'Save' : '1-Click Connect'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
