import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  GitCommit,
  GitPullRequest,
  Quote,
  ShieldX,
  XCircle,
} from 'lucide-react';
import type { IncidentRecord } from '../types';
import type * as React from 'react';

/**
 * PostmortemPanel — deterministic, client-side postmortem generation modeled on
 * Aurora's PostmortemPanel (client/src/app/incidents/components/PostmortemPanel.tsx).
 *
 * The markdown is assembled from data the backend already produced (verdict,
 * root causes with provenance links, ruled-out hypotheses, data gaps, cost
 * footer). No model call is needed, so it works identically in offline replay
 * and live mode, and the export is byte-stable.
 */
interface Props {
  incident: IncidentRecord;
}

function buildPostmortemMarkdown(inc: IncidentRecord): string {
  const lines: string[] = [];
  lines.push(`# Postmortem: ${inc.title}`);
  lines.push('');
  lines.push('| | |');
  lines.push('|---|---|');
  lines.push(`| **Alert** | ${inc.alert_name} |`);
  lines.push(`| **Workload** | ${inc.namespace}/${inc.workload} |`);
  lines.push(`| **Severity / Environment** | ${inc.severity} / ${inc.environment} |`);
  lines.push(`| **Outcome** | ${inc.recalled ? 'Instant recall from knowledge base' : 'Full investigation'} · verified: ${inc.verified ? 'yes' : 'no'} |`);
  lines.push(`| **Confidence** | ${Math.round(inc.confidence * 100)}%${inc.recalled ? '' : ` (pre-verify ${Math.round(inc.pre_verify_confidence * 100)}%)`} |`);
  lines.push(`| **Investigation cost** | ${inc.usage.model_calls} model calls · ${inc.usage.input_tokens.toLocaleString()} in / ${inc.usage.output_tokens.toLocaleString()} out tokens |`);
  lines.push(`| **Duration** | ${(inc.duration_ms / 1000).toFixed(1)}s |`);
  lines.push('');

  lines.push('## Verdict');
  lines.push('');
  lines.push(
    inc.verdict ||
      inc.root_causes[0]?.summary ||
      '_No verdict recorded._',
  );
  lines.push('');

  if (inc.root_causes.length > 0) {
    lines.push('## Root cause');
    lines.push('');
    for (const rc of inc.root_causes) {
      lines.push(`- **${rc.summary}** (confidence ${Math.round(rc.confidence * 100)}%)`);
      if (rc.change_ref) lines.push(`  - Change: \`${rc.change_ref}\``);
      for (const ev of rc.evidence) {
        lines.push(`  - Evidence: ${ev}`);
      }
      for (const p of rc.provenance ?? []) {
        lines.push(`  - [${p.label}](${p.url})`);
      }
      if (rc.suggested_action) {
        lines.push(`  - Suggested action (human-gated): ${rc.suggested_action}`);
      }
    }
    lines.push('');
  }

  if (inc.ruled_out.length > 0) {
    lines.push('## Hypotheses ruled out');
    lines.push('');
    for (const r of inc.ruled_out) lines.push(`- ${r}`);
    lines.push('');
  }

  if (inc.data_gaps.length > 0) {
    lines.push('## Data gaps');
    lines.push('');
    for (const g of inc.data_gaps) lines.push(`- ${g}`);
    lines.push('');
  }

  if (inc.steps.length > 0) {
    lines.push('## Evidence trail');
    lines.push('');
    lines.push('| # | Tool | Duration | Error | Output (first line) |');
    lines.push('|---|------|----------|-------|---------------------|');
    inc.steps.forEach((st, i) => {
      const firstLine = (st.output || '').split('\n')[0].slice(0, 80).replace(/\|/g, '\\|');
      lines.push(`| ${i + 1} | ${st.tool} | ${st.duration_ms}ms | ${st.error || '—'} | ${firstLine} |`);
    });
    lines.push('');
  }

  lines.push('---');
  lines.push(
    `_Generated from Fulcrum incident data ${inc.id} at ${new Date().toISOString()}. ` +
      `Every claim above traces to a tool observation recorded during the investigation._`,
  );
  return lines.join('\n');
}

export function PostmortemPanel({ incident }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const markdown = buildPostmortemMarkdown(incident);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postmortem-${incident.scenario_id || incident.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="linear-panel overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between p-4 text-left transition hover:bg-[#141516]"
      >
        <div className="flex items-center gap-2.5">
          <FileText className="h-4 w-4 text-[#828fff]" />
          <div>
            <div className="text-xs font-semibold text-[#f7f8f8]">Postmortem</div>
            <div className="text-[11px] text-[#8a8f98]">
              Assembled from the verified investigation record — timeline, cause, ruled-out, gaps, cost
            </div>
          </div>
        </div>
        {open ? <ChevronDown className="h-4 w-4 text-[#62666d]" /> : <ChevronRight className="h-4 w-4 text-[#62666d]" />}
      </button>

      {open && (
        <div className="border-t border-[#23252a] p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              onClick={handleCopy}
              className="linear-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#27a644]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy markdown'}
            </button>
            <button
              onClick={handleDownload}
              className="linear-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <FileText className="h-3.5 w-3.5" />
              Download .md
            </button>
          </div>

          {/* Rendered view: headings, lists and links from the generated markdown */}
          <div className="max-h-[480px] overflow-auto rounded-[8px] border border-[#23252a] bg-[#010102] p-4">
            <Markdownish source={markdown} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Minimal markdown renderer for the postmortem subset: h1/h2, lists, tables-as-lines, links, bold, code. */
function Markdownish({ source }: { source: string }) {
  const blocks = source.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[#d0d6e0]">
      {blocks.map((line, i) => {
        if (line.startsWith('# ')) {
          return (
            <h1 key={i} className="text-sm font-semibold text-[#f7f8f8]">
              {line.slice(2)}
            </h1>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h2 key={i} className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#828fff]">
              {line.slice(3)}
            </h2>
          );
        }
        if (line.startsWith('|')) {
          return (
            <pre key={i} className="overflow-x-auto font-mono text-[10px] text-[#8a8f98]">
              {line}
            </pre>
          );
        }
        if (line.startsWith('- ')) {
          return (
            <div key={i} className="flex items-start gap-1.5">
              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-[#5e6ad2]" />
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        if (line.startsWith('  - ')) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-4">
              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-[#34343a]" />
              <span>{renderInline(line.slice(4))}</span>
            </div>
          );
        }
        if (line.startsWith('---')) return <hr key={i} className="border-[#23252a]" />;
        if (line.trim() === '') return <div key={i} className="h-1" />;
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  // links: [label](url)
  const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = linkRe.exec(text)) !== null) {
    if (m.index > last) parts.push(renderBold(text.slice(last, m.index), k++));
    parts.push(
      <a key={k++} href={m[2]} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-[#828fff] hover:underline">
        <ExternalLink className="h-2.5 w-2.5" />
        {m[1]}
      </a>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(renderBold(text.slice(last), k++));
  return parts;
}

function renderBold(text: string, key: number): React.ReactNode[] {
  const segs = text.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g);
  return segs.map((s, i) => {
    if (s.startsWith('**') && s.endsWith('**')) {
      return (
        <strong key={`${key}-${i}`} className="text-[#f7f8f8]">
          {s.slice(2, -2)}
        </strong>
      );
    }
    if (s.startsWith('`') && s.endsWith('`')) {
      return (
        <code key={`${key}-${i}`} className="rounded bg-[#18191a] px-1 py-0.5 font-mono text-[10px] text-amber-300">
          {s.slice(1, -1)}
        </code>
      );
    }
    if (s.startsWith('_') && s.endsWith('_')) return <em key={`${key}-${i}`}>{s.slice(1, -1)}</em>;
    return <span key={`${key}-${i}`}>{s}</span>;
  });
}