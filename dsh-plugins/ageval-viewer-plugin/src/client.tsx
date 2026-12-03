import { sortByValue, sortSuites, timestamp, formatTimestamp, formatDuration } from './display.js';
import { Button as HostButton, Checkbox as HostCheckbox, Input as HostInput, SegmentedControl as HostSegments, IconFolderOpenOutlineRegular as BenchIcon, IconChecklistOutlineRegular as CountsIcon, IconCheckCircleOutlineRegular as RateIcon, IconClockOutlineRegular as TimeIcon, Tooltip as HostTooltip, IconBrowseOutlineRegular as BrowseIcon, IconRefreshOutlineRegular as RefreshIcon, IconSendOutlineRegular as SendIcon, IconPlusOutlineRegular as PlusIcon, IconArchiveOutlineRegular as ArchiveIcon, IconArchiveOffOutlineRegular as RestoreIcon, IconTrashOutlineRegular as TrashIcon, Switch as HostSwitch, IconInfoOutlineRegular as InfoIcon } from '@deepseek-ai/dsh-client-ui-primitives';
import { CustomSelect as Select } from './select';
import { createElement as h, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  classifyStep, filterItems, formatElapsedMs, groupInvokes, hasMultipleProfiles, inheritedCut,
  outlineText, parseTrajectory, statusText, stepBody, stepElapsedMs, stepIconName, stopText, visibleSteps,
} from './trajectory.js';

type DataSource = { kind: 'local' | 'ssh' | 'github'; path: string; host?: string; repo?: string; ref?: string; commit?: string };
type Host = { alias: string; hostName?: string; user?: string; port?: string };
type DirectoryEntry = { name: string; path: string };
type DirectoryScope = 'dataset' | 'parent';
type DirectorySubscription = {
  id: string; source: DataSource; scope: DirectoryScope; initialized: boolean; datasets: string[];
  scanning: boolean; stale: boolean; lastSuccess?: string; readError?: string;
  candidateCount?: number; pending?: number; capacity?: boolean;
};

type Row = {
  dataset: string; suite: string; model?: string; harness?: string; status: string;
  pass?: number | null; fail?: number | null; error?: number | null; expected?: number | null;
  passRate?: number | null; clean?: boolean; createdAt?: string | null; updatedAt?: string | null; updatedAtSource?: string | null; updatedAtState?: 'pending' | 'loading' | 'missing' | 'error'; updatedAtError?: string;
};
type Timing = { startedAt?: string | null; finishedAt?: string | null; durationMs?: number | null };
type Task = Timing & { taskId: string; status: string; score?: unknown; errorTitle?: string; errorMessage?: string; runId?: string; runIds?: string[] };
type DetailData = { row: Row; tasks: Task[]; errors: Record<string, number> };
type EvidenceFile = { bytes: number; truncated?: boolean; text: string };
type Attempt = { dataset: string; suite: string; taskId: string; runId: string; files?: Record<string, EvidenceFile>; warnings?: string[]; revision?: string };

const API = '/fstack-ageval/api';
const TAB_ID = 'fstack-ageval-viewer';
const NS = 'fstack-ageval-viewer';
const STYLE_TEXT = '__AGEVAL_CSS__';
const PREVIEW_LINES = 2.5;
const TICK = String.fromCharCode(96);
const FENCE = TICK + TICK + TICK;

const zh = {
  title: 'ageval', guide: '查看本机 ageval 运行结果', save: '保存', refresh: '刷新', loading: '读取中…',
  empty: '没有匹配的 suite', noRoot: '先填写 dataset 根目录', search: '搜索 suite / model / bench',
  selected: '已选', send: '发给当前 session', newSession: '新建 session', question: '让 agent 分析已选结果…',
  failed: '请求失败', sent: '已发送', currentUnavailable: '当前 session 不可用',
  readOnly: '只读', allBenches: '全部 bench', allModels: '全部 model', allStatuses: '全部状态', allVerdicts: '全部结果',
  clean: '完场, E=0', hasErrors: '有 ERROR', clear: '清除', addContext: '加入分析', suites: 'suites',
  passRate: '通过率', changeRoot: '更改', collapseRoot: '收起', files: '文件', noSteps: '这条 run 没有 trajectory.jsonl',
  noTasks: '没有匹配的 task', observational: '轨迹只记录过程，PASS 由独立评测给出。', fork: '以上继承自父 attempt',
  expandAll: '展开', collapseAll: '收起', copy: '复制', copied: '已复制', truncated: '已截断',
};
const dict = zh;

const ICONS: Record<string, [string, Record<string, string>][]> = {
  user: [['circle', { cx: '12', cy: '8', r: '4' }], ['path', { d: 'M5 20v-1a7 7 0 0 1 14 0v1' }]],
  agent: [['path', { d: 'M12 8V4H8' }], ['rect', { x: '4', y: '8', width: '16', height: '12', rx: '2' }], ['path', { d: 'M2 14h2M20 14h2M9 13v2M15 13v2' }]],
  thought: [['path', { d: 'M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 4' }], ['path', { d: 'M12 17h.01' }], ['path', { d: 'M8 19a6.5 6.5 0 1 1 9.2-6' }]],
  tool: [['path', { d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' }]],
  observation: [['path', { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z' }], ['circle', { cx: '12', cy: '12', r: '3' }]],
  terminal: [['path', { d: 'm4 17 6-6-6-6' }], ['path', { d: 'M12 19h8' }]],
  permission: [['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10' }]],
  message: [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
  grid: [['rect', { x: '3', y: '3', width: '7', height: '7', rx: '1' }], ['rect', { x: '14', y: '3', width: '7', height: '7', rx: '1' }], ['rect', { x: '14', y: '14', width: '7', height: '7', rx: '1' }], ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1' }]],
  search: [['circle', { cx: '11', cy: '11', r: '7' }], ['path', { d: 'm20 20-3.5-3.5' }]],
  pen: [['path', { d: 'M12 20h9' }], ['path', { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' }]],
  chevron: [['path', { d: 'm6 9 6 6 6-6' }]],
  arrowUp: [['path', { d: 'M12 19V5' }], ['path', { d: 'm5 12 7-7 7 7' }]],
  arrowDown: [['path', { d: 'M12 5v14' }], ['path', { d: 'm19 12-7 7-7-7' }]],
  sortArrows: [['path', { d: 'm8 9 4-4 4 4' }], ['path', { d: 'm8 15 4 4 4-4' }]],
  copy: [['rect', { x: '9', y: '9', width: '13', height: '13', rx: '2' }], ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }]],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
};

function get(ctx: any, name: string): any { try { return typeof ctx?.get === 'function' ? ctx.get(name) : ctx?.[name]; } catch { return undefined; } }
async function readJson(url: string, init?: RequestInit, source?: string): Promise<any> {
  const headers = new Headers(init?.headers);
  if (init?.method && init.method !== 'GET') { headers.set('content-type', 'application/json'); headers.set('x-ageval-action', '1'); }
  if (source) headers.set('x-ageval-source', source);
  const response = await fetch(url, { credentials: 'same-origin', ...init, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || dict.failed);
  return body;
}
function injectCss(): void {
  const style = document.querySelector('style[data-ageval-viewer]') || document.createElement('style');
  style.setAttribute('data-ageval-viewer', 'true');
  if (style.textContent !== STYLE_TEXT) style.textContent = STYLE_TEXT;
  if (!style.parentNode) document.head.appendChild(style);
}
function sessionIdOf(ctx: any, props: any): string | undefined {
  for (const id of [props?.sessionId, props?.tab?.sessionId]) if (typeof id === 'string' && id) return id;
  const rows = get(ctx, 'sessions')?.list?.getSnapshot?.()?.byId || {};
  for (const [id, row] of Object.entries(rows as Record<string, any>)) if ((row?.retainedBy?.mainView || 0) > 0) return id;
  return undefined;
}
function pct(value: number | null | undefined): string { return value == null ? '-' : (value * 100).toFixed(1) + '%'; }
function formatScore(value: unknown): string { return typeof value === 'number' && Number.isFinite(value) ? String(Number(value.toFixed(3))) : String(value); }
function benchLabel(name: string, root: string): string {
  if (name !== '.') return name;
  return root.split('/').filter(Boolean).pop() || 'dataset';
}
function verdictOf(status: string): 'pass' | 'fail' | 'error' | 'other' {
  const value = String(status || '').toLowerCase();
  if (value === 'pass' || value === 'passed') return 'pass';
  if (value === 'fail' || value === 'failed') return 'fail';
  if (value === 'error' || value === 'errored') return 'error';
  return 'other';
}
function scrollParent(node: HTMLElement): HTMLElement {
  let el: HTMLElement | null = node.parentElement;
  while (el) {
    const overflow = getComputedStyle(el).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return el;
    el = el.parentElement;
  }
  return (document.scrollingElement as HTMLElement) || document.documentElement;
}
function icon(name: string, className?: string) {
  const spec = ICONS[name] || ICONS.message;
  return h('svg', {
    viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2,
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className: className ? 'ageval-ico ' + className : 'ageval-ico',
  }, spec.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })));
}
function inlineNodes(text: string) {
  const nodes: any[] = [];
  const re = new RegExp('(' + TICK + '[^' + TICK + '\n]+' + TICK + ')|(\\*\\*([^*]+)\\*\\*)', 'g');
  let last = 0; let match: RegExpExecArray | null; let key = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    if (match[1]) nodes.push(h('code', { key: key++, className: 'ageval-inline-code' }, match[1].slice(1, -1)));
    else nodes.push(h('strong', { key: key++, className: 'ageval-strong' }, match[3]));
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}
function proseNodes(text: string) {
  const blocks: any[] = [];
  const lines = text.split('\n');
  let index = 0; let key = 0;
  while (index < lines.length) {
    if (lines[index].startsWith(FENCE)) {
      const buf: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].startsWith(FENCE)) { buf.push(lines[index]); index += 1; }
      if (index < lines.length) index += 1;
      blocks.push(h('pre', { key: key++, className: 'ageval-codeblock' }, buf.join('\n')));
      continue;
    }
    const buf: string[] = [];
    while (index < lines.length && !lines[index].startsWith(FENCE)) { buf.push(lines[index]); index += 1; }
    blocks.push(h('div', { key: key++, className: 'ageval-prose' }, inlineNodes(buf.join('\n'))));
  }
  return blocks;
}
function Button({ children, onClick, disabled, accent = false, quiet = false, className = '', label }: any) {
  return h(HostButton, { size: 'sm', variant: accent ? 'primary' : quiet ? 'ghost' : 'outline', className: 'ageval-host-button' + (className ? ' ' + className : ''), onClick, disabled, 'aria-label': label }, children);
}

export function ActionIcon({ glyph, label, onClick, disabled = false, accent = false, type = 'button' }: any) {
  return h(HostTooltip, { label, side: 'top', portal: true },
    h(HostButton, { type, size: 'sm', variant: accent ? 'primary' : 'ghost', className: 'ageval-action-icon', 'aria-label': label, disabled, onClick }, h(glyph, { width: 16, height: 16, 'aria-hidden': true })));
}
function ScoreRing({ value }: { value?: number | null }) {
  if (value == null || !Number.isFinite(value)) return h('span', { className: 'ageval-ring' }, '-');
  const ratio = Math.max(0, Math.min(1, value));
  const size = 18; const stroke = 2.5; const radius = (size - stroke) / 2; const circumference = 2 * Math.PI * radius;
  return h('span', { className: 'ageval-ring', title: pct(value) + ' ' + dict.passRate },
    h('svg', { width: size, height: size, viewBox: '0 0 ' + size + ' ' + size, className: 'ageval-ring-svg', 'aria-hidden': true },
      h('circle', { cx: size / 2, cy: size / 2, r: radius, className: 'ageval-ring-track', fill: 'none', strokeWidth: stroke }),
      ratio > 0 ? h('circle', { cx: size / 2, cy: size / 2, r: radius, className: 'ageval-ring-fill', fill: 'none', strokeWidth: stroke, strokeDasharray: (ratio * circumference) + ' ' + circumference, strokeLinecap: 'round' }) : null),
    h('span', { className: 'ageval-ring-label' }, pct(value)));
}
function Metrics({ row, compact = false }: { row: Row; compact?: boolean }) {
  const label = 'P ' + (row.pass ?? '-') + '  F ' + (row.fail ?? '-') + '  E ' + (row.error ?? '-');
  return h('span', { className: 'ageval-metrics', title: label, 'aria-label': label }, compact ? [row.pass ?? '-', row.fail ?? '-', row.error ?? '-'].join(' / ') : label);
}
function Banner({ error, message }: { error?: string; message?: string }) {
  if (error) return h('div', { className: 'ageval-banner ageval-banner--error', role: 'alert' }, error);
  if (message) return h('div', { className: 'ageval-banner ageval-banner--ok' }, message);
  return null;
}
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return h('button', {
    type: 'button', className: 'ageval-icon-btn', title: copied ? dict.copied : dict.copy, 'aria-label': copied ? dict.copied : dict.copy,
    onClick: (event: any) => {
      event.stopPropagation();
      navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }).catch(() => {});
    },
  }, icon(copied ? 'check' : 'copy'));
}
function StepItem({ step, stepId, hideTurn, allExpanded, expandGen }: { step: any; stepId: string; hideTurn: boolean; allExpanded: boolean; expandGen: number }) {
  const liRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const repositionRef = useRef(false);
  const [overflows, setOverflows] = useState(false);
  const [open, setOpen] = useState(true);
  const body = stepBody(step);
  const flags = body.flags;
  const elapsed = stepElapsedMs(step);
  const status = statusText(step);
  const stop = stopText(step);
  const failed = status && /fail|error|cancel/i.test(status);
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el || !body.text) { setOverflows(false); return; }
    const check = () => {
      const probe = el.firstElementChild instanceof HTMLElement ? el.firstElementChild : el;
      const lineHeight = parseFloat(getComputedStyle(probe).lineHeight);
      const line = Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : 20;
      setOverflows(el.scrollHeight > PREVIEW_LINES * line + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [body.text, body.kind]);
  useEffect(() => { if (!overflows || expandGen === 0) return; setOpen(allExpanded); }, [overflows, allExpanded, expandGen]);
  function toggle() {
    const li = liRef.current;
    if (li) {
      const scroller = scrollParent(li);
      const offset = parseFloat(getComputedStyle(scroller).getPropertyValue('--traj-invoke-h')) || 0;
      if (li.getBoundingClientRect().top - scroller.getBoundingClientRect().top < offset - 1) repositionRef.current = true;
    }
    setOpen(value => !value);
  }
  useLayoutEffect(() => {
    if (!repositionRef.current) return;
    repositionRef.current = false;
    const li = liRef.current;
    if (!li) return;
    const scroller = scrollParent(li);
    const offset = parseFloat(getComputedStyle(scroller).getPropertyValue('--traj-invoke-h')) || 0;
    scroller.scrollTop = Math.max(0, li.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - offset);
  }, [open]);
  const folded = Boolean(body.text) && overflows && !open;
  const rendered = !body.text ? null : body.kind === 'prose' ? proseNodes(body.text) : h('pre', { className: 'ageval-codeblock' }, body.text);
  return h('article', { ref: liRef, className: 'ageval-step' + (flags.isObservation ? ' ageval-step--observation' : ''), 'data-traj-step': stepId },
    h('div', { className: 'ageval-step-head' },
      h('div', { className: 'ageval-step-main' },
        h('div', { className: 'ageval-step-label ageval-step-label--' + flags.major }, icon(stepIconName(step)), h('span', null, flags.label)),
        !hideTurn && step.turn_index != null ? h('span', { className: 'ageval-turn' }, 'turn ' + step.turn_index) : null,
        flags.isToolCall && step.kind && step.kind !== flags.label ? h('span', { className: 'ageval-step-kind' }, step.kind) : null),
      h('div', { className: 'ageval-step-side' },
        status ? h('span', { className: failed ? 'ageval-error-text ageval-turn' : 'ageval-turn' }, status) : null,
        stop ? h('span', { className: 'ageval-turn' }, stop) : null,
        step.ok === false ? h('span', { className: 'ageval-error-text ageval-turn' }, 'not ok') : null,
        elapsed != null ? h('span', { className: 'ageval-turn' }, formatElapsedMs(elapsed)) : null,
        body.text && overflows ? h('button', { type: 'button', className: 'ageval-icon-btn', onClick: toggle, 'aria-expanded': open, 'aria-label': open ? '收起这一步' : '展开这一步' }, icon('chevron', open ? 'ageval-chevron ageval-chevron--open' : 'ageval-chevron')) : null,
        body.text ? h(CopyButton, { text: body.text }) : null)),
    body.text ? h('div', { className: 'ageval-step-body' + (folded ? ' ageval-step-body--fold' : ''), onClick: folded ? toggle : undefined }, h('div', { ref: contentRef }, rendered))
      : (flags.isToolCall || flags.isObservation || flags.isPermission) ? h('div', { className: 'ageval-step-empty' }, flags.isToolCall ? 'tool call (no args)' : flags.isObservation ? 'observation (empty)' : 'permission (no decision fields)') : null);
}
function Outline({ items, activeId, onJump }: { items: { id: string; text: string; icon: string; major: string; weight: number }[]; activeId: string | null; onJump: (id: string) => void }) {
  const [pointerOpen, setPointerOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const open = pointerOpen || keyOpen;
  const listRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (pointerOpen) return;
    const list = listRef.current;
    if (!list || !activeId) return;
    const button = list.querySelector<HTMLElement>('[data-outline-id="' + activeId + '"]');
    if (!button) return;
    const top = button.offsetTop; const bottom = top + button.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [activeId, open, pointerOpen]);
  if (items.length < 2) return null;
  const weights = items.map(item => item.weight);
  const minWeight = Math.min(...weights); const maxWeight = Math.max(...weights);
  return h('div', { className: 'ageval-outline-dock' }, h('nav', {
    ref: listRef, className: 'ageval-outline' + (open ? ' ageval-outline--open' : ''), 'aria-label': '轨迹大纲',
    onPointerEnter: () => setPointerOpen(true), onPointerLeave: () => setPointerOpen(false), onFocus: () => setKeyOpen(true),
    onBlur: (event: any) => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyOpen(false); },
  }, items.map(item => {
    const width = maxWeight <= minWeight ? 17 : 10 + Math.sqrt((item.weight - minWeight) / (maxWeight - minWeight)) * 14;
    return h('button', {
      key: item.id, type: 'button', className: 'ageval-outline-btn', 'data-outline-id': item.id, title: item.text, 'aria-label': item.text,
      'aria-current': item.id === activeId ? 'location' : undefined,
      onMouseDown: (event: any) => event.preventDefault(), onClick: () => onJump(item.id),
    }, open
      ? [icon(item.icon), h('span', { key: 't', className: 'ageval-outline-text' }, item.text)]
      : h('span', { className: 'ageval-outline-bar', style: { width: width + 'px' } }));
  })));
}
function StepList({ steps, hideTurn, allExpanded, expandGen, start = 0 }: { steps: any[]; hideTurn: boolean; allExpanded: boolean; expandGen: number; start?: number }) {
  return h('div', null, steps.map((step, index) => h(StepItem, { key: String(step.line || index) + '-' + String(start + index), step, stepId: 'traj-step-' + String(start + index), hideTurn, allExpanded, expandGen })));
}
function Trajectory({ raw, truncated }: { raw: string; truncated?: boolean }) {
  const steps = useMemo(() => visibleSteps(parseTrajectory(raw)), [raw]);
  const items = useMemo(() => filterItems(steps), [steps]);
  const [kind, setKind] = useState('all');
  const [allExpanded, setAllExpanded] = useState(true);
  const [expandGen, setExpandGen] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const portRef = useRef<HTMLDivElement | null>(null);
  const invokeRef = useRef<HTMLDivElement | null>(null);
  const shown = useMemo(() => kind === 'all' ? steps : steps.filter(step => classifyStep(step).major === kind), [steps, kind]);
  const multi = useMemo(() => hasMultipleProfiles(shown), [shown]);
  const blocks = useMemo(() => groupInvokes(shown), [shown]);
  const showInvoke = multi && blocks.length >= 2 && blocks.some(block => block.turn != null);
  const outline = useMemo(() => shown.map((step, index) => ({ id: 'traj-step-' + index, text: outlineText(step), icon: stepIconName(step), major: classifyStep(step).major, weight: Math.max(1, outlineText(step).length) })), [shown]);
  useEffect(() => { if (kind !== 'all' && items.length && !items.some(item => item.id === kind)) setKind('all'); }, [items, kind]);
  useEffect(() => { if (portRef.current) portRef.current.scrollTop = 0; }, [kind]);
  useLayoutEffect(() => {
    const header = invokeRef.current; const port = portRef.current;
    if (!showInvoke || !header || !port) { port?.style.removeProperty('--traj-invoke-h'); return; }
    const apply = () => port.style.setProperty('--traj-invoke-h', header.offsetHeight + 'px');
    const observer = new ResizeObserver(apply); observer.observe(header); apply();
    return () => observer.disconnect();
  }, [showInvoke, blocks]);
  useEffect(() => {
    const root = portRef.current;
    if (!root || outline.length < 2) return;
    const nodes = [...root.querySelectorAll<HTMLElement>('[data-traj-step]')];
    const visible = new Map<string, number>();
    const pick = () => { const top = [...visible.entries()].sort((a, b) => a[1] - b[1])[0]; if (top) setActiveId(top[0]); };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = entry.target.getAttribute('data-traj-step');
        if (!id) continue;
        if (entry.isIntersecting) visible.set(id, entry.boundingClientRect.top); else visible.delete(id);
      }
      pick();
    }, { root, rootMargin: '0px 0px -70% 0px', threshold: [0, 0.25] });
    nodes.forEach(node => observer.observe(node));
    setActiveId(outline[0]?.id ?? null);
    return () => observer.disconnect();
  }, [outline]);
  function jump(id: string) {
    const root = portRef.current;
    const el = root?.querySelector<HTMLElement>('[data-traj-step="' + id + '"]');
    if (!root || !el) return;
    setActiveId(id);
    const offset = parseFloat(getComputedStyle(root).getPropertyValue('--traj-invoke-h')) || 0;
    const dest = Math.max(0, el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - offset);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.scrollTo({ top: dest, behavior: !reduced && Math.abs(dest - root.scrollTop) < 1600 ? 'smooth' : 'auto' });
  }
  const cut = kind === 'all' ? inheritedCut(shown) : -1;
  let cursor = 0;
  const body = !shown.length ? h('div', { className: 'ageval-empty' }, '这个筛选下没有步骤') : showInvoke
    ? blocks.map((block, index) => {
        const start = cursor; cursor += block.steps.length;
        const who = block.profileId || '';
        const title = block.turn != null ? (who ? 'turn ' + block.turn + '  ' + who : 'turn ' + block.turn) : (who || 'turn');
        return h('section', { key: String(block.turn ?? 'x') + '-' + index },
          h('div', { ref: index === 0 ? invokeRef : undefined, className: 'ageval-invoke' }, title, h('span', { className: 'ageval-turn' }, block.steps.length + ' 步')),
          h(StepList, { steps: block.steps, hideTurn: true, allExpanded, expandGen, start }));
      })
    : h('div', null,
        cut >= 0 ? h(StepList, { steps: shown.slice(0, cut + 1), hideTurn: false, allExpanded, expandGen, start: 0 }) : null,
        cut >= 0 ? h('div', { className: 'ageval-fork' }, dict.fork) : null,
        h(StepList, { steps: cut >= 0 ? shown.slice(cut + 1) : shown, hideTurn: false, allExpanded, expandGen, start: cut >= 0 ? cut + 1 : 0 }));
  return h('div', { className: 'ageval-traj-host' },
    h('div', { className: 'ageval-traj-bar' },
      items.length ? h(Select, { value: items.some(item => item.id === kind) ? kind : 'all', onChange: setKind, aria: '轨迹步骤', className: 'ageval-traj-filter', options: items.map(item => [item.id, item.label] as [string, string]) }) : null,
      h('span', { className: 'ageval-traj-count' }, shown.length + ' 步' + (truncated ? ' · ' + dict.truncated : '')),
      h(Button, { quiet: true, onClick: () => { setAllExpanded(value => !value); setExpandGen(value => value + 1); }, label: allExpanded ? '收起全部' : '展开全部' }, allExpanded ? dict.collapseAll : dict.expandAll)),
    h('div', { className: 'ageval-traj-stage' },
      h('div', { ref: portRef, className: 'ageval-trace-port' }, body),
      h(Outline, { items: outline, activeId, onJump: jump })));
}
function prettyFile(text: string): string {
  if (text.length > 180000) return text;
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
}
function AttemptView({ attempt, onBack }: { attempt: Attempt; onBack: () => void }) {
  const files = attempt.files || {};
  const trajectory = files['trajectory.jsonl'];
  const others = Object.entries(files).filter(([name]) => name !== 'trajectory.jsonl');
  const [tab, setTab] = useState(trajectory ? 'trajectory' : 'files');
  let peek = '';
  try {
    const result = JSON.parse(files['result.json']?.text || '');
    const bits = [typeof result?.status === 'string' ? result.status : '', result?.score != null ? 'score ' + result.score : '', result?.reward != null ? 'reward ' + result.reward : ''].filter(Boolean);
    peek = bits.join('  ');
  } catch { /* result is optional */ }
  return h('div', { className: 'ageval-detail' },
    h('header', { className: 'ageval-detail-head' },
      h(Button, { className: 'ageval-back', onClick: onBack, label: '返回' }, '‹'),
      h('div', { className: 'ageval-detail-title' }, h('h3', null, attempt.taskId), h('div', { className: 'ageval-detail-sub' }, attempt.runId + (peek ? '  ' + peek : '')))),
    attempt.warnings?.length ? h(Banner, { error: attempt.warnings.join(' · ') }) : null,
    h('div', { className: 'ageval-tabs', role: 'tablist' },
      h('button', { type: 'button', className: 'ageval-tab' + (tab === 'trajectory' ? ' ageval-tab--on' : ''), onClick: () => setTab('trajectory') }, '轨迹'),
      others.length ? h('button', { type: 'button', className: 'ageval-tab' + (tab === 'files' ? ' ageval-tab--on' : ''), onClick: () => setTab('files') }, dict.files) : null),
    tab === 'files' ? h('div', { className: 'ageval-detail-scroll' }, others.map(([name, file]) => h('section', { key: name, className: 'ageval-file' }, h('h4', null, name + ' · ' + file.bytes + ' bytes' + (file.truncated ? ' · ' + dict.truncated : '')), h('pre', null, prettyFile(file.text)))))
      : trajectory?.text ? h('div', { className: 'ageval-traj-wrap' },
          h('p', { className: 'ageval-traj-note' }, dict.observational),
          h(Trajectory, { raw: trajectory.text, truncated: trajectory.truncated }))
        : h('div', { className: 'ageval-empty' }, dict.noSteps));
}
type TimingResult = { timing?: Timing; error?: string };
type TimingItem = { task: string; run: string };
const jobTimeColumns = [['startedAt', '开始时间'], ['finishedAt', '完成时间'], ['durationMs', '耗时']] as const;
type JobTimeField = 'startedAt' | 'finishedAt';
type JobSort = `${JobTimeField}-${'asc' | 'desc'}`;
const noAttemptOverrides: Record<string, string> = {};
function hasTiming(value: Timing) { return Boolean(value.startedAt || value.finishedAt || value.durationMs != null); }
function timingKey(task: string, run: string) { return JSON.stringify([task, run]); }
function timingField(task: Task, runId: string, result: TimingResult | undefined, field: keyof Timing) {
  if (!runId) return undefined;
  return result?.timing?.[field] ?? (runId === task.runId ? task[field] : undefined);
}
function jobTime(task: Task, field: JobTimeField, runs: Record<string, string>, timings: Record<string, TimingResult>) {
  const runId = runs[task.taskId] || task.runId || '';
  const time = runId && timestamp(timingField(task, runId, timings[timingKey(task.taskId, runId)], field));
  return time ? Date.parse(time) : null;
}
function sortButton<Column extends string>(column: Column, label: string, sort: string, onSort: (order: `${Column}-${'asc' | 'desc'}`) => void, ascFirst = false) {
  const active = sort.startsWith(column + '-');
  const asc = active ? sort.endsWith('-asc') : ascFirst;
  return h('button', {
    type: 'button',
    className: 'ageval-sort-btn' + (active ? ' is-on' : ''),
    title: '按' + label + '排序，再点切换方向',
    'aria-label': '按' + label + '排序' + (active ? '，当前' + (asc ? '升序' : '降序') : ''),
    onClick: () => onSort(column + '-' + (active ? (asc ? 'desc' : 'asc') : ascFirst ? 'asc' : 'desc')),
  }, icon(active ? (asc ? 'arrowUp' : 'arrowDown') : 'sortArrows'));
}
export function taskPage(tasks: Task[], page: number, size = 20) {
  const pages = Math.max(1, Math.ceil(tasks.length / size));
  const current = Math.min(Math.max(0, page), pages - 1);
  return { current, pages, items: tasks.slice(current * size, (current + 1) * size) };
}
function TaskTime({ task, runId, result, loading, field }: { task: Task; runId: string; result?: TimingResult; loading: boolean; field: keyof Timing }) {
  const timing = result?.timing || (runId === task.runId ? task : {});
  const value = timingField(task, runId, result, field);
  if (value != null && value !== '') return field === 'durationMs'
    ? h('span', { title: value + ' ms' }, formatDuration(value as number))
    : h('time', { dateTime: value, title: value }, formatTimestamp(value as string));
  return h('span', { className: result?.error ? 'ageval-error-text' : undefined, title: result?.error },
    result?.error ? '读取失败' : !runId ? '尚无 attempt' : result?.timing || hasTiming(timing) ? '未记录' : loading ? '读取中…' : '待获取');
}
export function JobTable({ tasks, runs, timings, loading, sort = '', onSort, onRunChange, onAttempt }: { tasks: Task[]; runs: Record<string, string>; timings: Record<string, TimingResult>; loading: boolean; sort?: JobSort | ''; onSort?: (order: JobSort) => void; onRunChange: (taskId: string, runId: string) => void; onAttempt: (task: Task, runId: string) => void }) {
  return h('table', { className: 'ageval-suite-table ageval-job-table', 'aria-label': 'Jobs' },
    h('colgroup', null,
      h('col', { className: 'ageval-col-identity' }), h('col', { className: 'ageval-col-verdict' }), h('col', { className: 'ageval-col-score' }),
      h('col', { className: 'ageval-col-attempt' }), h('col', { className: 'ageval-col-time' }), h('col', { className: 'ageval-col-time' }), h('col', { className: 'ageval-col-duration' })),
    h('thead', null, h('tr', { className: 'ageval-suite-group-row' },
      h('th', { scope: 'col' }, 'Task'), h('th', { scope: 'col' }, '结果'), h('th', { scope: 'col', className: 'ageval-table-score' }, '得分'), h('th', { scope: 'col' }, 'Attempt'),
      ...jobTimeColumns.map(([field, label]) => {
        const active = sort.startsWith(field + '-');
        return h('th', { key: field, scope: 'col', className: 'ageval-table-time', 'aria-sort': active ? (sort.endsWith('-asc') ? 'ascending' : 'descending') : undefined },
          h('span', { className: 'ageval-column-title' }, h(TimeIcon, { width: 14, height: 14, 'aria-hidden': true }), label,
            field !== 'durationMs' && onSort ? sortButton(field, label, sort, onSort) : null));
      }))),
    h('tbody', null, tasks.map(task => {
      const runId = runs[task.taskId] || task.runId || '';
      const ids = task.runIds?.length ? task.runIds : task.runId ? [task.runId] : [];
      return h('tr', {
        key: task.taskId, className: 'ageval-job-row' + (runId ? ' ageval-suite-row' : ''),
        onClick: (event: any) => { if (!runId || event.target.closest('input,select,button,label,[role="combobox"],[role="listbox"],[role="option"]')) return; onAttempt(task, runId); },
      },
        h('td', { className: 'ageval-table-identity' },
          runId ? h('button', { type: 'button', className: 'ageval-suite-link', title: task.taskId, 'aria-label': '查看 ' + task.taskId + ' 的 attempt', onClick: () => onAttempt(task, runId) }, task.taskId) : h('span', { className: 'ageval-job-name', title: task.taskId }, task.taskId),
          task.errorTitle ? h('div', { className: 'ageval-subline ageval-error-text', title: task.errorMessage || task.errorTitle }, task.errorTitle) : null),
        h('td', null, h('span', { className: 'ageval-verdict ageval-verdict--' + verdictOf(task.status), title: task.status }, verdictOf(task.status) === 'other' ? task.status || '-' : verdictOf(task.status))),
        h('td', { className: 'ageval-table-score' }, task.score == null ? h('span', { className: 'ageval-meta' }, '未记录') : h('span', { title: String(task.score) }, formatScore(task.score))),
        h('td', { className: 'ageval-table-attempt' }, ids.length > 1
          ? h(Select, { className: 'ageval-attempt-select', value: runId, aria: 'Attempt · ' + task.taskId, onChange: (value: string) => onRunChange(task.taskId, value), options: ids.map(id => [id, id] as [string, string]) })
          : h('span', { className: 'ageval-job-run', title: runId || '尚无 attempt' }, runId || '尚无 attempt')),
        ...jobTimeColumns.map(([field]) => h('td', { key: field, className: 'ageval-table-time' }, h(TaskTime, { task, runId, result: timings[timingKey(task.taskId, runId)], loading, field }))));
    })));
}
export function DetailView({ data, selected, error, busy, onBack, onToggle, onAttempt, onTimings }: { data: DetailData; selected: boolean; error: string; busy: string; onBack: () => void; onToggle?: () => void; onAttempt: (task: Task, runId: string) => void; onTimings?: (items: TimingItem[]) => Promise<{ results: (TimingResult & { taskId: string; runId: string })[] }> }) {
  const [query, setQuery] = useState('');
  const [verdict, setVerdict] = useState('all');
  const [bucket, setBucket] = useState('');
  const [sort, setSort] = useState<JobSort | ''>('');
  const [runs, setRuns] = useState(noAttemptOverrides);
  const [page, setPage] = useState({ index: 0, filter: '', data }), [retry, setRetry] = useState(0);
  const [timings, setTimings] = useState({} as Record<string, TimingResult>);
  const [timingBusy, setTimingBusy] = useState(false);
  const cache = useRef({} as Record<string, TimingResult>);
  const attemptPage = useRef<Task[] | null>(null);
  const batchReader = useRef(onTimings); batchReader.current = onTimings;
  useEffect(() => { cache.current = {}; attemptPage.current = null; setTimings({}); setRuns(noAttemptOverrides); }, [data]);
  const counts = useMemo(() => {
    const tally = { pass: 0, fail: 0, error: 0, other: 0 };
    for (const task of data.tasks) tally[verdictOf(task.status)] += 1;
    return tally;
  }, [data.tasks]);
  const tasks = useMemo(() => data.tasks.filter(task => {
    const needle = query.trim().toLowerCase();
    const hay = (task.taskId + ' ' + (task.errorTitle || '')).toLowerCase();
    return (!needle || hay.includes(needle)) && (verdict === 'all' || verdictOf(task.status) === verdict) && (!bucket || task.errorTitle === bucket);
  }), [data.tasks, query, verdict, bucket]);
  const sortField: JobTimeField | null = sort.startsWith('startedAt-') ? 'startedAt' : sort ? 'finishedAt' : null;
  const ordered = useMemo(() => sortField ? sortByValue(tasks, (task: Task) => jobTime(task, sortField, runs, timings), sort.endsWith('-desc')) : tasks, [tasks, sortField, sort, runs, timings]);
  const filter = JSON.stringify([query, verdict, bucket, sort]);
  // Reset before reading, whether the filtering or sorting changed.
  const paged = taskPage(ordered, page.data === data && page.filter === filter ? page.index : 0);
  const goPage = (index: number) => setPage({ index, filter, data });
  const changeSort = (next: JobSort) => { setSort(next); setPage({ index: 0, filter: JSON.stringify([query, verdict, bucket, next]), data }); };
  // A timing response can reorder rows across pages. Only user actions and new detail trigger a read.
  useEffect(() => {
    let alive = true;
    // Switching an Attempt may move its row off this sorted page before its time can be read.
    const visible = attemptPage.current || paged.items;
    attemptPage.current = null;
    const items = visible.flatMap(task => {
      const run = runs[task.taskId] || task.runId || '';
      const missing = sortField ? jobTime(task, sortField, runs, {}) == null : !hasTiming(run === task.runId ? task : {});
      return run && !cache.current[timingKey(task.taskId, run)] && missing ? [{ task: task.taskId, run }] : [];
    });
    if (!items.length || !batchReader.current) { setTimingBusy(false); return; }
    setTimingBusy(true);
    void batchReader.current(items).then(value => {
      if (!alive) return;
      const results = new Map(value.results.map(item => [timingKey(item.taskId, item.runId), item]));
      for (const item of items) cache.current[timingKey(item.task, item.run)] = results.get(timingKey(item.task, item.run)) || { error: 'Batch response missing task' };
      setTimings({ ...cache.current });
    }).catch((cause: Error) => {
      if (!alive) return;
      for (const item of items) cache.current[timingKey(item.task, item.run)] = { error: cause.message };
      setTimings({ ...cache.current });
    }).finally(() => { if (alive) setTimingBusy(false); });
    return () => { alive = false; };
  }, [data, filter, paged.current, runs, retry]);
  const row = data.row;
  return h('div', { className: 'ageval-detail' },
    h('header', { className: 'ageval-detail-head' },
      h(Button, { className: 'ageval-back', onClick: onBack, label: '返回' }, '‹'),
      h('div', { className: 'ageval-detail-title' }, h('h3', null, (row.dataset === '.' ? '' : row.dataset + '/') + row.suite), h('div', { className: 'ageval-detail-sub' }, [row.model || 'model unknown', busy].filter(Boolean).join('  '))),
      h(ScoreRing, { value: row.passRate })),
    h(Banner, { error }),
    h('div', { className: 'ageval-kpis' }, onToggle ? h(HostCheckbox, { className: 'ageval-check', checked: selected, onChange: onToggle, label: selected ? '已加入分析' : dict.addContext }) : null, h(Metrics, { row }), h('span', { className: 'ageval-meta' }, row.status)),
    Object.keys(data.errors).length ? h('div', { className: 'ageval-chips' }, Object.entries(data.errors).map(([name, count]) => h(HostButton, { key: name, size: 'sm', variant: bucket === name ? 'toolbar' : 'ghost', 'aria-pressed': bucket === name, onClick: () => setBucket(current => current === name ? '' : name) }, name + ' ' + count))) : null,
    h('div', { className: 'ageval-chips' }, h(HostSegments, { id: 'ageval-task-verdict', value: verdict, onChange: setVerdict, label: 'Task 结果分组', className: 'ageval-verdict-segments', options: [['all', '全部 ' + data.tasks.length], ['pass', 'PASS ' + counts.pass], ['fail', 'FAIL ' + counts.fail], ['error', 'ERROR ' + counts.error]].map(([value, label]) => ({ value, label })) })),
    h('p', { className: 'ageval-traj-note' }, 'Suite 创建：' + formatTimestamp(row.createdAt) + ' · 更新：' + (row.updatedAt ? formatTimestamp(row.updatedAt) : '未记录')),
    h('div', { className: 'ageval-task-tools' }, h(HostInput, { className: 'ageval-task-search', value: query, placeholder: '搜索 task', 'aria-label': '搜索 task', onChange: (event: any) => setQuery(event.target.value) }),
      h('div', { className: 'ageval-pagination' },
        h('span', { className: 'ageval-meta', 'aria-live': 'polite' }, `${tasks.length} jobs · ${paged.current + 1} / ${paged.pages} 页 · 每页 20`),
        h(Button, { disabled: paged.current === 0, onClick: () => goPage(paged.current - 1) }, '上一页'),
        h(Button, { disabled: paged.current + 1 >= paged.pages, onClick: () => goPage(paged.current + 1) }, '下一页'),
        h(ActionIcon, { glyph: RefreshIcon, label: '重新读取本页时间', disabled: timingBusy || !onTimings, onClick: () => { for (const task of paged.items) delete cache.current[timingKey(task.taskId, runs[task.taskId] || task.runId || '')]; setTimings({ ...cache.current }); setRetry(value => value + 1); } }))),
    h('div', { className: 'ageval-detail-scroll ageval-jobs-scroll' }, tasks.length
      ? h(JobTable, { tasks: paged.items, runs, timings, loading: timingBusy, sort, onSort: changeSort, onRunChange: (taskId: string, runId: string) => { attemptPage.current = paged.items; setRuns(prev => ({ ...prev, [taskId]: runId })); }, onAttempt })
      : h('div', { className: 'ageval-empty' }, dict.noTasks)));
}
export function UpdatedTime({ row }: { row: Row }) {
  const state = row.updatedAtState;
  const label = row.updatedAt ? formatTimestamp(row.updatedAt) : state === 'pending' ? '时间待获取' : state === 'loading' ? '读取中…' : state === 'error' ? '更新时间读取失败' : '更新时间未记录';
  const title = row.updatedAt ? (row.updatedAtSource === 'evidence-mtime' ? '摘要文件修改时间 · ' : row.updatedAtSource === 'finished_at' ? '完成时间（未记录 updated_at） · ' : '') + row.updatedAt : row.updatedAtError || label;
  return h('time', { dateTime: row.updatedAt || undefined, title, className: state === 'error' && !row.updatedAt ? 'ageval-error-text' : undefined }, label);
}
function SuiteList({ rows, bench, selected, onToggle, onOpen, sort, onSort }: { rows: Row[]; bench: string; selected: Record<string, Row>; onToggle: (row: Row) => void; onOpen: (row: Row) => void; sort: string; onSort: (order: string) => void }) {
  const sortBtn = (column: string, ascFirst: boolean, label: string) => sortButton(column, label, sort, onSort, ascFirst);
  return h('tbody', { className: 'ageval-suite-group', 'aria-label': bench },
    h('tr', { className: 'ageval-suite-group-row' },
      h('th', { className: 'ageval-table-bench-mark', 'aria-label': 'Bench 分组' }, h(BenchIcon, { className: 'ageval-bench-icon', width: 16, height: 16, 'aria-hidden': true })),
      h('th', { scope: 'rowgroup', className: 'ageval-table-identity' }, bench, sortBtn('name', true, 'Suite 名称')),
      h('th', { scope: 'col', className: 'ageval-table-rate' }, h('span', { className: 'ageval-column-title' }, h(RateIcon, { width: 14, height: 14, 'aria-hidden': true }), '通过率', sortBtn('rate', false, '通过率'))),
      h('th', { scope: 'col', className: 'ageval-table-counts' }, h('span', { className: 'ageval-column-title' }, h(CountsIcon, { width: 14, height: 14, 'aria-hidden': true }), 'P / F / E')),
      h('th', { scope: 'col', className: 'ageval-table-time' }, h('span', { className: 'ageval-column-title' }, h(TimeIcon, { width: 14, height: 14, 'aria-hidden': true }), '创建时间', sortBtn('time', false, '创建时间'))),
      h('th', { scope: 'col', className: 'ageval-table-time' }, h('span', { className: 'ageval-column-title' }, h(TimeIcon, { width: 14, height: 14, 'aria-hidden': true }), '更新时间', sortBtn('updated', false, '更新时间')))),
    ...rows.map(row => {
      const key = row.dataset + '/' + row.suite;
      return h('tr', {
        key, className: 'ageval-suite-row' + (selected[key] ? ' ageval-suite-row--selected' : ''),
        onClick: (event: any) => { if (event.target.closest('input,button,label')) return; onOpen(row); },
      },
        h('td', { className: 'ageval-table-check' }, h(HostCheckbox, { className: 'ageval-check ageval-check--compact', checked: Boolean(selected[key]), onChange: () => onToggle(row), label: dict.selected + ' ' + key })),
        h('td', { className: 'ageval-table-identity' },
          h('button', { type: 'button', className: 'ageval-suite-link', onClick: () => onOpen(row), title: row.suite }, row.suite),
          h('div', { className: 'ageval-subline', title: [row.model, row.harness].filter(Boolean).join(' · ') }, [row.model || 'model unknown', row.harness].filter(Boolean).join(' · '))),
        h('td', { className: 'ageval-table-rate' }, h(ScoreRing, { value: row.passRate })),
        h('td', { className: 'ageval-table-counts' }, h(Metrics, { row, compact: true })),
        h('td', { className: 'ageval-table-time' }, h('time', { dateTime: row.createdAt || undefined, title: row.createdAt || '时间未记录' }, formatTimestamp(row.createdAt))),
        h('td', { className: 'ageval-table-time' }, UpdatedTime({ row })));
    }));
}
export function SuiteTable({ groups, root, selected, onToggle, onOpen, sort, onSort }: { groups: [string, Row[]][]; root: string; selected: Record<string, Row>; onToggle: (row: Row) => void; onOpen: (row: Row) => void; sort: string; onSort: (order: string) => void }) {
  return h('table', { className: 'ageval-suite-table', 'aria-label': 'Suite runs，按 bench 分组' },
    h('colgroup', null, h('col', { className: 'ageval-col-check' }), h('col', { className: 'ageval-col-identity' }), h('col', { className: 'ageval-col-rate' }), h('col', { className: 'ageval-col-counts' }), h('col', { className: 'ageval-col-time' }), h('col', { className: 'ageval-col-time' })),
    ...groups.map(([name, rows]) => h(SuiteList, { key: name, rows, bench: benchLabel(name, root), selected, onToggle, onOpen, sort, onSort })));
}
function sourceDisplay(source: DataSource): string {
  return source.kind === 'github' ? `${source.repo}@${source.ref || 'HEAD'} · ${source.path || '/'}` : source.kind === 'ssh' ? `${source.host} · ${source.path}` : source.path;
}
function GitHubAvatar({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return h('span', { className: 'ageval-github-avatar', 'aria-hidden': true }, url && !failed
    ? h('img', { src: url, alt: '', width: 32, height: 32, referrerPolicy: 'no-referrer', onError: () => setFailed(true) })
    : icon('user'));
}
function GitHubPicker({ source, onChoose }: { source: DataSource | null; onChoose: (s: DataSource) => Promise<void> }) {
  const [auth, setAuth] = useState<any>(null);
  const [repo, setRepo] = useState(source?.kind === 'github' ? source.repo || '' : '');
  const [ref, setRef] = useState(source?.kind === 'github' ? source.ref || 'HEAD' : 'HEAD');
  const [path, setPath] = useState(source?.kind === 'github' ? source.path : '');
  const [listing, setListing] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [watchLogin, setWatchLogin] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    let alive = true, timer: ReturnType<typeof setTimeout>;
    const update = async () => {
      try {
        const value = await readJson(API + '/github/auth');
        if (!alive) return;
        setAuth(value);
        if (watchLogin && !value.authenticated && ['starting', 'pending'].includes(value.login?.status)) timer = setTimeout(update, 3000);
      } catch (cause: any) { if (alive) setError(cause.message); }
    };
    void update();
    return () => { alive = false; clearTimeout(timer); generation.current++; };
  }, [watchLogin]);
  const browse = async (at: string) => {
    const version = ++generation.current;
    setBusy(true); setError(''); setListing(null);
    try {
      const value = await readJson(API + '/github/list', { method: 'POST', body: JSON.stringify({ kind: 'github', repo: repo.trim(), ref: ref.trim() || 'HEAD', path: at }) });
      if (version === generation.current) { setListing(value); setPath(value.path); }
    } catch (cause: any) { if (version === generation.current) setError(cause.message); }
    finally { if (version === generation.current) setBusy(false); }
  };
  const startLogin = async () => {
    setError('');
    try { const login = await readJson(API + '/github/login', { method: 'POST', body: '{}' }); setAuth((value: any) => ({ ...value, login })); setWatchLogin(value => value + 1); }
    catch (cause: any) { setError(cause.message); }
  };
  const change = (set: (value: string) => void, value: string) => { generation.current++; set(value); setListing(null); setBusy(false); };
  return h('div', { className: 'ageval-github-picker' },
    h('div', { className: 'ageval-github-auth' },
      h('div', { className: 'ageval-github-identity' },
        auth?.authenticated ? h(GitHubAvatar, { url: auth.avatarUrl }) : null,
        h('div', { className: 'ageval-github-account' }, h('span', { className: 'ageval-host-name' }, auth?.authenticated ? `已连接 GitHub · ${auth.account}` : 'GitHub 账号'), h('p', { className: 'ageval-source-caption' }, auth?.authenticated ? '复用本机 gh 登录；凭证仅由 Host 使用。' : '公开仓库无需登录；私有仓库需要有读取权限的 GitHub 账号。'))),
      auth?.authenticated ? h(Button, { quiet: true, onClick: () => { setWatchLogin(0); void readJson(API + '/github/auth').then(setAuth).catch((cause: Error) => setError(cause.message)); } }, '检查登录') : h(Button, { onClick: startLogin, disabled: auth?.loginAvailable === false || ['starting','pending'].includes(auth?.login?.status) }, '登录 GitHub')),
    !auth?.authenticated && ['starting', 'pending'].includes(auth?.login?.status) ? h(Button, { quiet: true, onClick: () => { void readJson(API + '/github/login/cancel', { method: 'POST', body: '{}' }).then(login => { setAuth((value: any) => ({ ...value, login })); setWatchLogin(0); }); } }, '取消登录') : null,
    auth?.loginAvailable === false ? h('p', { className: 'ageval-source-caption' }, '未找到 GitHub CLI。安装 gh 后运行 gh auth login --hostname github.com --web，再重新打开此页。') : null,
    !auth?.authenticated && auth?.login?.userCode ? h('div', { className: 'ageval-github-login', role: 'status' },
      h('span', null, '在 GitHub 授权页输入一次性代码：'), h('code', null, auth.login.userCode),
      h('a', { href: 'https://github.com/login/device', target: '_blank', rel: 'noopener noreferrer', className: 'ageval-button' }, '打开授权页')) : null,
    auth?.login?.error ? h('p', { className: 'ageval-banner--error' }, auth.login.error) : null,
    h('form', { className: 'ageval-github-form', onSubmit: (event: any) => { event.preventDefault(); void browse(path.trim()); } },
      h('label', null, '仓库', h('input', { className: 'ageval-control', value: repo, placeholder: 'owner/repository', onChange: (event: any) => change(setRepo, event.target.value) })),
      h('label', null, '分支 / tag / commit', h('input', { className: 'ageval-control', value: ref, placeholder: 'HEAD', onChange: (event: any) => change(setRef, event.target.value) })),
      h('label', { className: 'ageval-github-path' }, '仓库内目录', h('input', { className: 'ageval-control', value: path, placeholder: 'datasets/full-frontier（留空为仓库根目录）', onChange: (event: any) => change(setPath, event.target.value) })),
      h('button', { className: 'ageval-button', type: 'submit', disabled: busy || !repo.trim() }, busy ? '读取中…' : '浏览目录')),
    listing ? h('div', { className: 'ageval-github-tree' },
      h('div', { className: 'ageval-source-caption' }, `${listing.source.repo} · ${listing.source.commit.slice(0, 8)} · /${listing.path}`),
      h('div', { className: 'ageval-tree-entries' },
        listing.path ? h('button', { className: 'ageval-tree-row', type: 'button', onClick: () => void browse(listing.path.split('/').slice(0, -1).join('/')) }, '‹ 上一级') : null,
        listing.entries.map((entry: any) => h('button', { key: entry.path, className: 'ageval-tree-row', type: 'button', onClick: () => void browse(entry.path) }, icon('chevron'), entry.name)),
        !listing.entries.length ? h('p', { className: 'ageval-source-caption' }, '此目录没有子目录') : null),
      h(Button, { accent: true, disabled: busy, onClick: () => { setBusy(true); void onChoose(listing.source).catch((cause: any) => { setBusy(false); setError(cause.message); }); } }, '保存并打开此目录')) : null,
    h('p', { className: 'ageval-source-caption' }, '只读取已提交的轻量证据；固定到所选 commit，不克隆仓库、不下载 box 或 LFS 大文件。重新打开保存项可更新到分支最新版本。'),
    error ? h('p', { className: 'ageval-banner--error', role: 'alert' }, error) : null);
}
export function SourcePicker({ source, recent, onChoose, onRemove, onClose, onSubscribe }: {
  source: DataSource | null; recent: DataSource[]; onChoose?: (s: DataSource) => Promise<void>; onRemove?: (s: DataSource) => Promise<void>; onClose: () => void;
  onSubscribe?: (s: DataSource, scope: DirectoryScope) => Promise<void>;
}) {
  const [mode, setMode] = useState<'local' | 'ssh' | 'github' | 'saved'>(onSubscribe && source?.kind === 'github' ? 'local' : source?.kind || 'local');
  const [scope, setScope] = useState<DirectoryScope>('dataset');
  const tabs = ([['local', '本机'], ['ssh', 'SSH 服务器'], ['github', 'GitHub'], ['saved', '已保存路径']] as const).filter(([id]) => !onSubscribe || id !== 'github');
  const saved = onSubscribe ? recent.filter(item => item.kind !== 'github') : recent;
  const commitLabel = onSubscribe ? '订阅此目录' : '保存并打开';
  const [hosts, setHosts] = useState<Host[]>([]);
  const [host, setHost] = useState(source?.host || '');
  const [path, setPath] = useState(onSubscribe && source?.kind === 'github' ? '' : source?.path || '');
  const [listing, setListing] = useState<{ path: string; entries: DirectoryEntry[]; truncated?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const sequence = useRef(0), dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current; element?.showModal();
    let mounted = true;
    void readJson(API + '/ssh/hosts').then(result => { if (mounted) setHosts(result.hosts || []); }).catch(error => { if (mounted) setFailure(error.message); });
    return () => { mounted = false; sequence.current++; element?.close(); };
  }, []);
  const browse = async (alias: string, location?: string) => {
    const request = ++sequence.current;
    if (alias !== host) setPath('');
    setHost(alias); setBusy(true); setFailure(''); setListing(null);
    try {
      const home = location ? null : await readJson(API + '/ssh/test', { method: 'POST', body: JSON.stringify({ host: alias }) });
      const result = await readJson(API + '/ssh/list', { method: 'POST', body: JSON.stringify({ host: alias, path: location || home.home }) });
      if (request === sequence.current) { setPath(result.path); setListing(result); }
    } catch (error: any) { if (request === sequence.current) setFailure(error.message); }
    finally { if (request === sequence.current) setBusy(false); }
  };
  const choose = async (picked: DataSource) => {
    setBusy(true); setFailure('');
    try { if (onSubscribe) await onSubscribe(picked, scope); else await onChoose?.(picked); } catch (error: any) { setFailure(error.message); } finally { setBusy(false); }
  };
  const removeSaved = async (picked: DataSource) => {
    setBusy(true); setFailure('');
    try { await onRemove?.(picked); } catch (error: any) { setFailure(error.message); }
    finally { setBusy(false); }
  };
  return h('dialog', { ref: dialog, className: 'ageval-source-dialog', 'aria-labelledby': 'ageval-source-title', onCancel: onClose },
    h('div', { className: 'ageval-modal-head' }, h('h3', { id: 'ageval-source-title' }, onSubscribe ? '订阅追踪目录' : '选择数据源'), h(Button, { quiet: true, onClick: onClose, label: '关闭' }, '×')),
    onSubscribe ? h('div', { className: 'ageval-subscription-scope' },
      h(HostSegments, { id: 'ageval-subscription-scope', label: '目录追踪范围', value: scope, disabled: busy, onChange: (value: DirectoryScope) => setScope(value), options: [{ value: 'dataset', label: '单个 dataset' }, { value: 'parent', label: '父目录' }] }),
      h('p', { className: 'ageval-source-caption' }, scope === 'parent' ? '发现此目录下的直属 dataset，包括以后新增的 dataset。' : '只发现此目录中的 suite run，不扫描同级目录。')) : null,
    h('div', { className: 'ageval-source-tabs', role: 'tablist', 'aria-label': '数据源分组' },
      ...tabs.map(([id, label]) => h('button', {
        key: id, id: `ageval-source-tab-${id}`, type: 'button', role: 'tab',
        className: 'ageval-tab' + (mode === id ? ' ageval-tab--on' : ''),
        'aria-selected': mode === id, 'aria-controls': 'ageval-source-panel', tabIndex: mode === id ? 0 : -1,
        disabled: busy,
        onClick: () => { sequence.current++; setMode(id); setPath(source?.kind === id ? source.path : ''); if (id === 'ssh') setHost(source?.host || ''); setFailure(''); setListing(null); },
        onKeyDown: (event: any) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const ids = tabs.map(([tabId]) => tabId);
          const index = ids.indexOf(mode);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length;
          document.getElementById(`ageval-source-tab-${ids[next]}`)?.click();
          document.getElementById(`ageval-source-tab-${ids[next]}`)?.focus();
        },
      }, label))),
    h('div', { id: 'ageval-source-panel', role: 'tabpanel', 'aria-labelledby': `ageval-source-tab-${mode}` },
    mode === 'saved' ? h('div', { className: 'ageval-saved-paths' },
      h('p', { className: 'ageval-source-caption' }, onSubscribe ? '订阅不会切换当前浏览的数据源。' : '删除只移除保存记录，不删除文件，也不中断当前数据源。'),
      saved.length ? saved.map(item => h('div', { key: sourceDisplay(item), className: 'ageval-saved-path-row' },
        h('button', { type: 'button', className: 'ageval-saved-path-open', disabled: busy, onClick: () => void choose(item), title: sourceDisplay(item) },
          icon(item.kind === 'ssh' ? 'terminal' : 'grid'),
          h('span', { className: 'ageval-saved-path-info' }, h('span', { className: 'ageval-saved-path-name' }, item.kind === 'github' ? item.repo : item.kind === 'ssh' ? item.host : '本机'), h('span', { className: 'ageval-saved-path-location' }, item.path))),
        !onSubscribe && onRemove ? h('button', { type: 'button', className: 'ageval-saved-path-remove', disabled: busy, 'aria-label': `删除保存记录：${sourceDisplay(item)}`, title: '仅删除此保存记录', onClick: (event: any) => { event.stopPropagation(); void removeSaved(item); } }, '删除记录') : null))
        : h('div', { className: 'ageval-empty' }, '还没有已保存路径')) :
    mode === 'github' ? h(GitHubPicker, { source, onChoose: choose }) :
    mode === 'local' ? h('div', { className: 'ageval-source-local' },
      h('label', { htmlFor: 'ageval-local-path' }, onSubscribe ? '本机目录' : 'Dataset 根目录'),
      h('input', { id: 'ageval-local-path', className: 'ageval-control', value: path, placeholder: '/path/to/dataset-root', disabled: busy, onChange: (event: any) => setPath(event.target.value) }),
      h(Button, { accent: true, disabled: busy || !path.startsWith('/'), onClick: () => void choose({ kind: 'local', path }) }, commitLabel)) :
      h('div', { className: 'ageval-source-ssh' },
        h('div', { className: 'ageval-host-list', 'aria-label': 'SSH Hosts' }, hosts.length ? hosts.map(item => h('button', {
          key: item.alias, type: 'button', className: `ageval-host-row${host === item.alias ? ' is-selected' : ''}`,
          disabled: busy, onClick: () => void browse(item.alias),
        }, h('span', { className: 'ageval-host-name' }, item.alias), h('span', { className: 'ageval-host-meta' }, item.hostName ? `${item.user || ''}@${item.hostName}:${item.port || 22}` : 'SSH 配置'))) : h('p', { className: 'ageval-source-caption' }, '没有找到 SSH Host 别名')),
        h('div', { className: 'ageval-tree' },
          host ? h('form', { className: 'ageval-tree-location', onSubmit: (event: any) => { event.preventDefault(); void browse(host, path); } },
            h('input', { className: 'ageval-control', value: path, 'aria-label': '远程路径', placeholder: '/home/user/datasets', disabled: busy, onChange: (event: any) => setPath(event.target.value) }),
            h('button', { type: 'submit', className: 'ageval-button', disabled: busy || !path.startsWith('/') }, '前往')) : null,
          busy ? h('div', { className: 'ageval-empty', role: 'status' }, '正在读取远程目录…') : listing ? h('div', { className: 'ageval-tree-entries' },
            listing.path !== '/' ? h('button', { type: 'button', className: 'ageval-tree-row', onClick: () => void browse(host, listing.path.replace(/\/[^/]+\/?$/, '') || '/') }, '‹ 上一级') : null,
            listing.entries.map(entry => h('button', { key: entry.path, type: 'button', className: 'ageval-tree-row', onClick: () => void browse(host, entry.path) }, icon('chevron'), entry.name)),
            !listing.entries.length ? h('p', { className: 'ageval-source-caption' }, '此目录没有子目录') : null,
            listing.truncated ? h('p', { className: 'ageval-source-caption' }, '仅显示前 500 个目录，可输入路径继续') : null) : h('div', { className: 'ageval-empty' }, '选择 Host 后逐层浏览目录'),
          !busy && (onSubscribe ? host && path.startsWith('/') : listing) ? h(Button, { accent: true, onClick: () => void choose({ kind: 'ssh', host, path: onSubscribe ? path : listing!.path }) }, onSubscribe ? commitLabel : '保存并打开此目录') : null))),
    failure ? h('p', { className: 'ageval-banner ageval-banner--error', role: 'alert' }, failure) : null,
    h('div', { className: 'ageval-modal-foot' }, h('span', { className: 'ageval-source-caption' }, onSubscribe ? '首次跳过已结束的 run · 之后自动发现新 run' : '只读 · 按需读取证据，不同步工作区'), h(Button, { onClick: onClose }, '取消')));
}
type CacheInfo = { storage: 'memory'; entries: number; bytes: number; maxEntries: number; maxBytes: number; diskPath: null };
function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
export function SettingsPage() {
  const [info, setInfo] = useState<CacheInfo | null>(null);
  const [busy, setBusy] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [storage, setStorage] = useState<{ dataDir: string; defaultDir: string; settingsFile: string; custom: boolean } | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);

  const loadStorage = async () => {
    const value = await readJson(API + '/settings');
    if (!alive.current) return;
    setStorage(value);
    setDraft(value.dataDir);
  };

  useEffect(() => {
    alive.current = true;
    void Promise.all([
      readJson(API + '/cache').then(value => { if (alive.current) setInfo(value); })
        .catch((cause: Error) => { if (alive.current) setError(cause.message); }),
      loadStorage().catch((cause: Error) => { if (alive.current) setError(cause.message); }),
    ]).finally(() => { if (alive.current) setBusy(false); });
    return () => { alive.current = false; };
  }, []);

  const action = async (clear: boolean) => {
    setBusy(true); setError(''); setMessage(''); setConfirm(false);
    try {
      const value = await readJson(API + (clear ? '/cache/clear' : '/cache'), clear ? { method: 'POST', body: '{}' } : undefined);
      if (alive.current) { setInfo(value); if (clear) setMessage('Host 内存缓存已清理，当前页面和已保存路径保持不变。'); }
    } catch (cause: any) { if (alive.current) setError(cause.message); }
    finally { if (alive.current) setBusy(false); }
  };

  const saveDir = async () => {
    setSaving(true); setError(''); setMessage('');
    try {
      await readJson(API + '/settings', { method: 'PUT', body: JSON.stringify({ dataDir: draft }) });
      if (alive.current) { await loadStorage(); setMessage('已保存。重启 Host 后生效，现有数据已随设置迁移。'); }
    } catch (cause: any) { if (alive.current) setError(cause.message); }
    finally { if (alive.current) setSaving(false); }
  };

  const openDir = async () => {
    setError('');
    try { await readJson(API + '/settings/open', { method: 'POST', body: JSON.stringify({ dataDir: draft }) }); }
    catch (cause: any) { if (alive.current) setError(cause.message); }
  };

  return h('div', { className: 'ageval-cache-body' },
    h('section', { className: 'ageval-settings-group' },
      h('h3', { className: 'ageval-settings-title' }, '数据目录'),
      h('p', { className: 'ageval-cache-note' }, '追踪登记、阶段历史和来源配置都放在这里。改动会迁移现有文件，重启 Host 后生效。'),
      h('div', { className: 'ageval-settings-row' },
        h('input', {
          className: 'ageval-settings-input', value: draft, spellCheck: false,
          onChange: (event: any) => setDraft(event.target.value),
          placeholder: storage?.defaultDir ?? '~/.dsh/ageval-viewer', 'aria-label': '数据目录',
        }),
        h(Button, { disabled: saving || !draft.trim() || draft === storage?.dataDir, onClick: () => void saveDir() }, saving ? '保存中…' : '保存'),
        h(Button, { quiet: true, disabled: !draft.trim(), onClick: () => void openDir(), label: '打开数据目录' }, '打开文件夹')),
      storage?.custom ? h('p', { className: 'ageval-cache-note' }, `默认位置：${storage.defaultDir}；设置文件：${storage.settingsFile}`) : h('p', { className: 'ageval-cache-note' }, `默认位置，未自定义。设置文件：${storage?.settingsFile ?? ''}`)),
    h('section', { className: 'ageval-settings-group' },
      h('h3', { className: 'ageval-settings-title' }, '缓存'),
      h('div', { className: 'ageval-cache-summary' },
        h('span', { className: 'ageval-host-name' }, '本地磁盘缓存'), h('span', null, '未启用 · 0 B')),
      h('p', { className: 'ageval-cache-note' }, '没有缓存目录可打开。远端数据仅按需传入内存，不创建本地镜像或临时证据文件。'),
      h('dl', { className: 'ageval-cache-policies' },
        h('div', null, h('dt', null, '本机'), h('dd', null, '直接读取原文件，不另存缓存。')),
        h('div', null, h('dt', null, 'SSH'), h('dd', null, '每次按需读取服务器证据，不保留 Host 端缓存。')),
        h('div', null, h('dt', null, 'GitHub'), h('dd', null, '仅目录树有 Host 内存缓存；证据文件按需读取，不落盘。'))),
      h('div', { className: 'ageval-cache-summary' },
        h('span', { className: 'ageval-host-name' }, 'GitHub 目录树 · 内存'),
        h('span', { role: 'status' }, info ? `${info.entries} 项 · ${formatBytes(info.bytes)}` : busy ? '读取中…' : '状态不可用')),
      h('p', { className: 'ageval-cache-note' }, info ? `按序列化数据估算占用，上限 ${info.maxEntries} 项 / ${formatBytes(info.maxBytes)}；重载插件即释放。当前页面中的列表和轨迹保留到关闭或替换，不计入此项。` : '清理仅释放插件维护的 GitHub 目录树缓存。'),
      h('p', { className: 'ageval-cache-note' }, '清理不会删除本机或远端原文件，不影响 GitHub 登录、配置或已保存路径。头像可能由浏览器按 HTTP 策略缓存，不在此处清理。'),
      confirm ? h('div', { className: 'ageval-cache-confirm' },
        h('p', null, '清理 GitHub 目录树内存缓存？下次浏览时会重新读取。'),
        h('div', { className: 'ageval-cache-actions' }, h(Button, { onClick: () => setConfirm(false) }, '取消'), h(Button, { accent: true, onClick: () => void action(true) }, '确认清理'))) : null,
      error ? h('p', { className: 'ageval-banner--error', role: 'alert' }, error) : null,
      message ? h('p', { className: 'ageval-banner--ok', role: 'status' }, message) : null,
      h('div', { className: 'ageval-cache-actions' },
        h(Button, { quiet: true, disabled: busy, onClick: () => void action(false) }, '刷新状态'),
        h(Button, { disabled: busy || !info?.entries || confirm, onClick: () => setConfirm(true) }, '清理内存缓存'))));
}

function timeLabel(value?: string): string { return value ? new Date(value).toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '尚未读取'; }
function deltaLabel(delta: any): string {
  if (!delta) return '首次观测 · 尚无对比阶段';
  if (!delta.comparable) return '不可直接对比：' + delta.reason;
  const signed = (n: number | null) => n == null ? '—' : (n >= 0 ? '+' : '') + n;
  return `净变化 P ${signed(delta.pass)} / F ${signed(delta.fail)} / E ${signed(delta.error)}`;
}
function serverLabel(source: DataSource): string {
  return source.kind === 'ssh' ? source.host || 'SSH' : source.kind === 'github' ? `GitHub · ${source.repo}` : '本机';
}
export function trackingGroups(runs: any[]) {
  const servers = new Map<string, { label: string; datasets: Map<string, { label: string; path: string; runs: any[] }> }>();
  for (const run of runs) {
    const source: DataSource = run.source;
    const server = JSON.stringify([source.kind, source.host || source.repo || '']);
    const path = run.dataset === '.' ? source.path : `${source.path.replace(/\/$/, '')}/${run.dataset}`;
    const key = JSON.stringify([path, source.ref || '', source.commit || '']);
    if (!servers.has(server)) servers.set(server, { label: serverLabel(source), datasets: new Map() });
    const datasets = servers.get(server)!.datasets;
    if (!datasets.has(key)) datasets.set(key, { label: benchLabel(run.dataset, path), path, runs: [] });
    datasets.get(key)!.runs.push(run);
  }
  return [...servers];
}
export function TrackingTable({ runs, grouped = false, selectedIds, sending, busy, onToggle, onOpen, onRefresh, onArchive, onStage, onAutoUpdate, onRemove, onInfo, infoId, expanded, label, setLabel, onCheckpoint, collapsed = [], onToggleCollapse }: any) {
  const heading = (glyph: any, text: string) => h('span', { className: 'ageval-column-title' }, h(glyph, { width: 14, height: 14, 'aria-hidden': true }), text);
  const groupRow = (key: string, label: string) => h('tbody', { key }, h('tr', { className: 'ageval-tracking-scope-row' }, h('th', { colSpan: 7 }, label)));
  const renderRun = (run: any) => {
      const stages = [...run.stages];
      const last = stages.at(-1);
      if (!run.suppressLatestPreview && run.latest && (!last || last.row && JSON.stringify([last.row, last.revision]) !== JSON.stringify([run.latest.row, run.latest.revision]))) stages.push({ ...run.latest, label: '当前观测', preview: true });
      const collapsedRun = collapsed.includes(run.id);
      const stageCount = stages.length;
      const signed = (value: any) => typeof value === 'number' ? (value >= 0 ? '+' : '') + value : '—';
      const renderStage = (stage: any, index: number) => {
        const d = stage.delta;
        return h('tr', { key: stage.id || stage.at + ':' + index, className: 'ageval-tracking-stage-row' },
          h('td', { className: 'ageval-stage-mark', 'aria-hidden': true }, h(index === 0 ? BenchIcon : TimeIcon, { width: 14, height: 14 })),
          h('td', { className: 'ageval-table-identity' }, h('span', { className: 'ageval-stage-label' }, stage.label),
            h('div', { className: 'ageval-subline', title: stage.readError || undefined }, stage.readError ? '读取失败 · ' + stage.readError : `完成 ${stage.row?.finished ?? '—'} / ${stage.row?.expected ?? '—'}`)),
          h('td', { className: 'ageval-table-rate' }, h(ScoreRing, { value: stage.row?.passRate })),
          h('td', { className: 'ageval-table-counts' }, stage.row ? h(Metrics, { row: stage.row, compact: true }) : '—'),
          h('td', { className: 'ageval-table-delta', title: deltaLabel(d) }, d?.comparable ? [d.pass, d.fail, d.error].map(signed).join(' / ') : d ? '不可比较' : '—'),
          h('td', { className: 'ageval-table-time' }, h('time', { dateTime: stage.at, title: stage.at }, formatTimestamp(stage.at))),
          h('td', { className: 'ageval-table-actions' }, stage.id ? h('div', { className: 'ageval-floating-actions ageval-stage-actions', role: 'group', 'aria-label': '本次采样操作' }, h(ActionIcon, { glyph: TrashIcon, label: '删除这次采样记录', disabled: Boolean(busy), onClick: () => onRemove(run, stage) })) : null));
      };
      // Collapsed keeps the latest sampling row so the run still shows its current result.
      const latestRow = stageCount ? [renderStage(stages[stageCount - 1], stageCount - 1)] : [];
      return h('tbody', { key: run.id, 'aria-label': run.title },
        h('tr', { className: 'ageval-suite-group-row ageval-tracking-group-row', 'data-track-run': run.id },
          h('th', { className: 'ageval-table-check' }, h(HostCheckbox, { className: 'ageval-check ageval-check--compact', checked: selectedIds.includes(run.id), disabled: sending || (!selectedIds.includes(run.id) && selectedIds.length >= 24), onChange: () => onToggle(run.id), label: '加入 AI 分析：' + run.title })),
          h('th', { scope: 'rowgroup', className: 'ageval-table-identity' },
            h('button', { type: 'button', className: 'ageval-collapse-btn', 'aria-expanded': !collapsedRun, title: collapsedRun ? '展开采样记录' : '收起采样记录', 'aria-label': (collapsedRun ? '展开 ' : '收起 ') + run.title, onMouseDown: (event: any) => event.preventDefault(), onClick: () => onToggleCollapse(run.id) }, icon('chevron', collapsedRun ? 'ageval-chevron' : 'ageval-chevron ageval-chevron--open')),
            h('button', { type: 'button', className: 'ageval-suite-link', onClick: () => onOpen(run), disabled: Boolean(busy), title: run.title }, run.title),
            stageCount ? h('span', { className: 'ageval-stage-count', 'aria-hidden': true }, String(stageCount)) : null),
          h('th', { scope: 'col', className: 'ageval-table-rate' }, heading(RateIcon, '通过率')),
          h('th', { scope: 'col', className: 'ageval-table-counts' }, heading(CountsIcon, 'P / F / E')),
          h('th', { scope: 'col', className: 'ageval-table-delta' }, 'ΔP / ΔF / ΔE'),
          h('th', { scope: 'col', className: 'ageval-table-time' }, heading(TimeIcon, '采样时间')),
          h('th', { className: 'ageval-table-actions' }, h('div', { className: 'ageval-floating-actions', role: 'group', 'aria-label': 'Suite 追踪操作' },
            h(HostTooltip, { label: '自动更新追踪记录', side: 'top', portal: true }, h('span', { className: 'ageval-auto-switch' }, h(HostSwitch, { checked: run.autoUpdate !== false && !run.subscriptionInactive, disabled: Boolean(busy) || run.subscriptionInactive, label: '自动更新追踪记录', onChange: (enabled: boolean) => onAutoUpdate(run.id, enabled) }))),
            h(ActionIcon, { glyph: RefreshIcon, label: '刷新并记录本次结果', disabled: Boolean(busy), onClick: () => onRefresh(run.id) }),
            h(ActionIcon, { glyph: PlusIcon, label: '记录命名阶段', disabled: Boolean(busy), onClick: () => onStage(run.id) }),
            h(ActionIcon, { glyph: InfoIcon, label: '查看来源与采样设置', onClick: () => onInfo(run.id) }),
            h(ActionIcon, { glyph: run.archived ? RestoreIcon : ArchiveIcon, label: run.archived ? '恢复追踪' : '归档（不停止实验）', disabled: Boolean(busy), onClick: () => onArchive(run) })))),
        ...(collapsedRun ? latestRow : [
        infoId === run.id ? h('tr', null, h('td', { colSpan: 7 }, h('dl', { className: 'ageval-run-details' },
          h('dt', null, '数据源'), h('dd', null, sourceDisplay(run.source)), h('dt', null, 'Suite'), h('dd', null, run.dataset + '/' + run.suite),
          h('dt', null, '采样方式'), h('dd', null, run.subscriptionInactive ? '目录订阅已取消 · 仅手动刷新' : run.autoUpdate === false ? '仅手动刷新' : '自动更新 · ' + run.refreshSeconds + ' 秒'),
          h('dt', null, '最近读取'), h('dd', null, timeLabel(run.lastSuccess)), h('dt', null, '证据状态'), h('dd', null, run.readError || run.latest?.row?.status || '等待证据'),
          h('dt', null, '存活检查'), h('dd', null, '未验证')))) : null,
        ...stages.map(renderStage),
        !stages.length ? h('tr', null, h('td', { colSpan: 7, className: 'ageval-source-caption' }, '暂无采样记录，点击刷新记录一次结果。')) : null,
        expanded === run.id ? h('tr', null, h('td', null), h('td', { colSpan: 6 }, h('form', { className: 'ageval-stage-form', onSubmit: (event: any) => { event.preventDefault(); onCheckpoint(run.id); } },
          h('input', { className: 'ageval-control', value: label, maxLength: 120, placeholder: '阶段名称（可选）', 'aria-label': '阶段名称', onChange: (event: any) => setLabel(event.target.value) }),
          h(ActionIcon, { glyph: PlusIcon, label: '保存阶段检查点', type: 'submit', disabled: Boolean(busy) })))) : null, ]));
  };
  const bodies = grouped ? trackingGroups(runs).flatMap(([server, group]) => [groupRow(server, group.label), ...[...group.datasets.values()].flatMap(dataset => dataset.runs.map(renderRun))]) : runs.map(renderRun);
  return h('table', { className: 'ageval-suite-table ageval-tracking-table', 'aria-label': '追踪实验阶段进度' },
    h('colgroup', null, h('col', { className: 'ageval-col-check' }), h('col'), h('col', { className: 'ageval-col-rate' }), h('col', { className: 'ageval-col-counts' }), h('col', { className: 'ageval-col-delta' }), h('col', { className: 'ageval-col-time' }), h('col', { className: 'ageval-col-actions' })), ...bodies);
}
function SubscriptionList({ subscriptions, busy, onScan, onRemove }: { subscriptions: DirectorySubscription[]; busy: string; onScan: (id: string) => void; onRemove: (sub: DirectorySubscription) => void }) {
  if (!subscriptions.length) return null;
  return h('details', { className: 'ageval-subscriptions', open: true },
    h('summary', null, `目录订阅 · ${subscriptions.length}`),
    ...subscriptions.map(sub => {
      const state = sub.readError ? (sub.stale ? '数据已过期 · ' : '扫描失败 · ') + sub.readError : sub.scanning ? '扫描中…' : !sub.initialized ? '等待首次扫描…' :
        `${sub.datasets.length} 个 dataset · ${sub.candidateCount ?? 0} 个 run${sub.pending ? ` · ${sub.capacity ? '登记已满，' : ''}待登记 ${sub.pending}` : ''}${sub.stale ? ' · 数据已过期' : ''}`;
      return h('div', { className: 'ageval-subscription-row', key: sub.id },
        h('div', { className: 'ageval-subscription-info' },
          h('span', { className: 'ageval-subscription-title', title: sourceDisplay(sub.source) }, sourceDisplay(sub.source)),
          h('span', { className: 'ageval-source-caption' }, `${sub.scope === 'parent' ? '父目录' : '单个 dataset'} · ${state}${sub.lastSuccess ? ` · 上次成功 ${timeLabel(sub.lastSuccess)}` : ''}`)),
        h(ActionIcon, { glyph: RefreshIcon, label: '立即扫描此目录', disabled: Boolean(busy) || sub.scanning, onClick: () => onScan(sub.id) }),
        h(ActionIcon, { glyph: TrashIcon, label: '取消目录订阅', disabled: Boolean(busy), onClick: () => onRemove(sub) }));
    }));
}
export function TrackingPanel({ ctx, props, source = null, recent = [] }: { ctx: any; props: any; source?: DataSource | null; recent?: DataSource[] }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]), [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false), [message, setMessage] = useState('');
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [runs, setRuns] = useState<any[]>([]), [showArchived, setShowArchived] = useState(false);
  const [subscriptions, setSubscriptions] = useState<DirectorySubscription[]>([]);
  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [removeSubscription, setRemoveSubscription] = useState<DirectorySubscription | null>(null);
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const [active, setActive] = useState<any>(null), [detail, setDetail] = useState<DetailData | null>(null), [attempt, setAttempt] = useState<Attempt | null>(null);
  const [expanded, setExpanded] = useState(''), [label, setLabel] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [infoId, setInfoId] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [activeTrackId, setActiveTrackId] = useState('');
  const alive = useRef(true), version = useRef(0), listVersion = useRef(0), scrollRef = useRef<HTMLDivElement | null>(null);
  const load = useCallback(async () => {
    const request = ++listVersion.current;
    const result = await readJson(API + '/tracking');
    if (alive.current && request === listVersion.current) {
      setRuns(result.runs || []);
      setSubscriptions(result.subscriptions || []);
      const valid = new Set((result.runs || []).map((run: any) => run.id));
      setSelectedIds(ids => ids.filter(id => valid.has(id)));
    }
  }, []);
  useEffect(() => {
    alive.current = true; let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try { await load(); } catch (cause: any) { if (alive.current) setError(cause.message); }
      if (alive.current) timer = setTimeout(tick, 5000);
    };
    void tick(); return () => { alive.current = false; version.current++; clearTimeout(timer); };
  }, [load]);
  const action = async (route: string, body: any) => {
    setBusy(body.id || 'all'); setError('');
    try { await readJson(API + '/tracking/' + route, { method: 'POST', body: JSON.stringify(body) }); await load(); return true; }
    catch (cause: any) { if (alive.current) setError(cause.message); return false; }
    finally { if (alive.current) setBusy(''); }
  };
  const subscribe = async (picked: DataSource, scope: DirectoryScope) => {
    await readJson(API + '/tracking/subscriptions/add', { method: 'POST', body: JSON.stringify({ source: picked, scope }) });
    if (alive.current) {
      setSubscribeOpen(false);
      setShowArchived(false);
      try { await load(); } catch (cause: any) { if (alive.current) setError(cause.message); }
    }
  };
  const open = async (run: any) => {
    const request = ++version.current; setBusy(run.id); setError('');
    try { const value = await readJson(API + '/tracking/suite?id=' + encodeURIComponent(run.id)); if (alive.current && request === version.current) { setActive(run); setDetail(value); setAttempt(null); } }
    catch (cause: any) { if (alive.current && request === version.current) setError(cause.message); }
    finally { if (alive.current && request === version.current) setBusy(''); }
  };
  const openAttempt = async (task: Task, runId: string) => {
    const request = ++version.current; setBusy(active.id); setError('');
    try { const value = await readJson(API + '/tracking/attempt?id=' + encodeURIComponent(active.id) + '&task=' + encodeURIComponent(task.taskId) + '&run=' + encodeURIComponent(runId)); if (alive.current && request === version.current) setAttempt(value); }
    catch (cause: any) { if (alive.current && request === version.current) setError(cause.message); }
    finally { if (alive.current && request === version.current) setBusy(''); }
  };
  const toggleAnalysis = (id: string) => setSelectedIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : ids.length < 24 ? [...ids, id] : ids);
  const sendAnalysis = async (target: 'current' | 'new') => {
    if (sending || !selectedIds.length) return;
    let sessionId = sessionIdOf(ctx, props);
    if (target === 'current' && !sessionId) { setError(dict.currentUnavailable); return; }
    setSending(true); setError(''); setMessage('');
    try {
      const body = await readJson(API + '/tracking/context', { method: 'POST', body: JSON.stringify({ ids: selectedIds, question }) });
      const sessions = get(ctx, 'sessions');
      if (target === 'new') sessionId = await sessions.create({});
      const conversation = sessions?.scope(sessionId)?.get?.('conversation');
      if (!conversation?.send) throw new Error(dict.currentUnavailable);
      await conversation.send(body.text);
      if (alive.current) setMessage(dict.sent);
    } catch (cause: any) { if (alive.current) setError(cause.message); }
    finally { if (alive.current) setSending(false); }
  };
  const visible = runs.filter(run => showArchived ? run.archived : !run.archived);
  const trackRuns = trackingGroups(visible).flatMap(([, group]: any) => [...group.datasets.values()].flatMap((dataset: any) => dataset.runs));
  const trackKey = trackRuns.map(run => run.id).join(',');
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || trackRuns.length < 2) { setActiveTrackId(''); return; }
    const nodes = [...root.querySelectorAll<HTMLElement>('[data-track-run]')];
    const seen = new Map<string, number>();
    const pick = () => { const top = [...seen.entries()].sort((a, b) => a[1] - b[1])[0]; if (top) setActiveTrackId(top[0]); };
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) { const id = entry.target.getAttribute('data-track-run'); if (!id) continue; if (entry.isIntersecting) seen.set(id, entry.boundingClientRect.top); else seen.delete(id); }
      pick();
    }, { root, rootMargin: '0px 0px -55% 0px', threshold: [0, 0.25] });
    nodes.forEach(node => observer.observe(node));
    setActiveTrackId(trackRuns[0]?.id ?? '');
    return () => observer.disconnect();
  }, [trackKey]);
  const jumpTrack = (id: string) => {
    const root = scrollRef.current; const el = root?.querySelector<HTMLElement>('[data-track-run="' + id + '"]');
    if (!root || !el) return;
    const dest = Math.max(0, el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 4);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.scrollTo({ top: dest, behavior: reduced ? 'auto' : 'smooth' });
  };
  const toggleCollapse = (id: string) => setCollapsed(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
  const allCollapsed = trackRuns.length > 0 && trackRuns.every(run => collapsed.includes(run.id));
  const toggleAllCollapsed = () => setCollapsed(allCollapsed ? [] : trackRuns.map(run => run.id));
  if (attempt) return h(AttemptView, { attempt, onBack: () => { version.current++; setAttempt(null); setError(''); } });
  if (detail) return h(DetailView, { data: detail, selected: selectedIds.includes(active.id), error, busy: busy ? dict.loading : '', onBack: () => { version.current++; setDetail(null); setActive(null); setError(''); }, onToggle: () => toggleAnalysis(active.id), onAttempt: openAttempt, onTimings: (items: TimingItem[]) => readJson(API + '/tracking/timings', { method: 'POST', body: JSON.stringify({ id: active.id, items }) }) });
  return h('div', { className: 'ageval-tracking' },
    h('div', { className: 'ageval-tracking-toolbar' },
      h('span', { className: 'ageval-source-caption' }, showArchived ? '已归档采样记录' : '采样记录'),
      h(Button, { onClick: () => setSubscribeOpen(true), disabled: Boolean(busy) }, '订阅目录'),
      h(ActionIcon, { glyph: showArchived ? TimeIcon : ArchiveIcon, label: showArchived ? '返回追踪中' : '查看已归档', onClick: () => setShowArchived(value => !value) }),
      h(ActionIcon, { glyph: RefreshIcon, label: busy === 'all' ? '刷新中…' : '刷新全部 suite', disabled: Boolean(busy) || !visible.length, onClick: () => void action('refresh', {}) }),
      visible.length > 1 ? h(Button, { quiet: true, disabled: Boolean(busy), onClick: toggleAllCollapsed, label: allCollapsed ? '展开全部实验' : '收起全部实验' }, allCollapsed ? dict.expandAll : dict.collapseAll) : null),
    h(Banner, { error, message }),
    h('div', { className: 'ageval-tracking-stage' },
      h('div', { ref: scrollRef, className: 'ageval-tracking-scroll' },
        !showArchived ? h(SubscriptionList, { subscriptions, busy, onScan: (id: string) => void action('subscriptions/scan', { id }), onRemove: setRemoveSubscription }) : null,
        visible.length ? h(TrackingTable, {
        runs: visible, grouped: true, selectedIds, sending, busy, onToggle: toggleAnalysis, onOpen: open,
        onRefresh: (id: string) => void action('refresh', { id }),
        onArchive: (run: any) => void action('archive', { id: run.id, archived: !run.archived }),
        onAutoUpdate: (id: string, enabled: boolean) => void action('auto-update', { id, enabled }),
        onRemove: (run: any, stage: any) => setDeleteTarget({ id: run.id, title: run.title, stage }),
        infoId, onInfo: (id: string) => setInfoId(value => value === id ? '' : id),
        onStage: (id: string) => { setExpanded(value => value === id ? '' : id); setLabel(''); }, expanded, label, setLabel,
        onCheckpoint: (id: string) => { void action('refresh', { id, label: label.trim(), checkpoint: true }); setLabel(''); },
        collapsed, onToggleCollapse: toggleCollapse,
      }) : h('div', { className: 'ageval-empty' }, showArchived ? '没有已归档记录' : subscriptions.length ? '还没有符合条件的 suite run。目录订阅会继续扫描。' : '暂无追踪记录。可订阅目录，也可在浏览结果中登记单个 suite。')),
      trackRuns.length > 1 ? h(Outline, { items: trackRuns.map(run => ({ id: run.id, text: run.title, icon: 'grid', major: '', weight: (run.stages?.length || 0) + 1 })), activeId: activeTrackId, onJump: jumpTrack }) : null),
    h('p', { className: 'ageval-tracking-note' }, '手动刷新每次保存一行；自动采样有变化时每 5 分钟保存。Δ 为净变化，进程存活未验证。'),
    h('div', { className: 'ageval-composer' },
      h('input', { className: 'ageval-control', value: question, disabled: sending, placeholder: '让 AI 分析已选追踪记录和阶段变化…', 'aria-label': '追踪记录分析问题', maxLength: 12000, onChange: (event: any) => setQuestion(event.target.value), onKeyDown: (event: any) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void sendAnalysis('current'); } } }),
      h('div', { className: 'ageval-composer-actions' },
        h(Button, { quiet: true, disabled: !selectedIds.length, onClick: () => setSelectionOpen(true) }, `${selectedIds.length} 已选`),
        h(ActionIcon, { glyph: SendIcon, label: sending ? '发送中…' : dict.send, disabled: sending || !selectedIds.length, onClick: () => void sendAnalysis('current') }),
        h(ActionIcon, { glyph: PlusIcon, label: dict.newSession + '并分析', disabled: sending || !selectedIds.length, onClick: () => void sendAnalysis('new') }))),
    subscribeOpen ? h(SourcePicker, { source, recent, onSubscribe: subscribe, onClose: () => setSubscribeOpen(false) }) : null,
    removeSubscription ? h('div', { className: 'ageval-modal-backdrop', onClick: () => { if (!busy) setRemoveSubscription(null); } },
      h('div', { className: 'ageval-modal', role: 'dialog', 'aria-modal': true, 'aria-label': '取消目录订阅', onClick: (event: any) => event.stopPropagation() },
        h('div', { className: 'ageval-modal-head' }, h('h3', null, '取消目录订阅')),
        h('div', { className: 'ageval-delete-description' }, `停止扫描「${sourceDisplay(removeSubscription.source)}」？已发现的 suite 和阶段历史保留。其他订阅或手动登记覆盖的 suite 仍自动采样。`),
        h('div', { className: 'ageval-modal-foot' }, h(Button, { disabled: Boolean(busy), onClick: () => setRemoveSubscription(null) }, '返回'),
          h(Button, { disabled: Boolean(busy), onClick: async () => { if (await action('subscriptions/remove', { id: removeSubscription.id })) setRemoveSubscription(null); } }, '确认取消订阅')))) : null,
    deleteTarget ? h('div', { className: 'ageval-modal-backdrop', onClick: () => { if (!busy) setDeleteTarget(null); } },
      h('div', { className: 'ageval-modal', role: 'dialog', 'aria-modal': true, 'aria-label': '删除这次采样记录', onClick: (event: any) => event.stopPropagation() },
        h('div', { className: 'ageval-modal-head' }, h('h3', null, '删除这次采样记录')),
        h('div', { className: 'ageval-delete-description' }, `删除「${deleteTarget.title}」中的「${deleteTarget.stage.label}」（${formatTimestamp(deleteTarget.stage.at)}）？只移除这一条采样，保留 suite 登记、其他阶段和实际实验文件。`),
        h('div', { className: 'ageval-modal-foot' }, h(Button, { disabled: Boolean(busy), onClick: () => setDeleteTarget(null) }, '取消'),
          h(Button, { disabled: Boolean(busy), onClick: async () => { if (await action('stage/remove', { id: deleteTarget.id, stageId: deleteTarget.stage.id })) setDeleteTarget(null); } }, busy ? '删除中…' : '确认删除')))) : null,
    selectionOpen ? h('div', { className: 'ageval-modal-backdrop', onClick: () => setSelectionOpen(false) },
      h('div', { className: 'ageval-modal', role: 'dialog', 'aria-modal': true, 'aria-label': '已选追踪记录', onClick: (event: any) => event.stopPropagation() },
        h('div', { className: 'ageval-modal-head' }, h('h3', null, '已选追踪记录'), h(Button, { quiet: true, onClick: () => setSelectionOpen(false), label: '关闭' }, '×')),
        h('div', { className: 'ageval-modal-list' }, selectedIds.map(id => {
          const run = runs.find(item => item.id === id);
          return h('div', { key: id, className: 'ageval-selected-row' }, h('div', { className: 'ageval-suite-main' }, h('div', null, run?.title || id), h('div', { className: 'ageval-subline' }, run ? sourceDisplay(run.source) : id)), h(Button, { quiet: true, disabled: sending, onClick: () => toggleAnalysis(id) }, '取消选择'));
        })),
        h('div', { className: 'ageval-modal-foot' }, h(Button, { quiet: true, disabled: sending, onClick: () => setSelectedIds([]) }, '清除选择'), h(Button, { onClick: () => setSelectionOpen(false) }, '完成')))) : null);
}
function App({ ctx, props }: { ctx: any; props: any }) {
  const [view, setView] = useState<'browse' | 'tracking'>('browse');
  const [root, setRoot] = useState('');
  const [source, setSource] = useState<DataSource | null>(null);
  const [scope, setScope] = useState('');
  const [draftRoot, setDraftRoot] = useState('');
  const [recent, setRecent] = useState<DataSource[]>([]);
  const [sourceOpen, setSourceOpen] = useState(false);
  const loadVersion = useRef(0);
  const [rows, setRows] = useState([] as Row[]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('time-desc');
  const [bench, setBench] = useState('all');
  const [model, setModel] = useState('all');
  const [status, setStatus] = useState('all');
  const [verdict, setVerdict] = useState('all');
  const [selected, setSelected] = useState({} as Record<string, Row>);
  const [detail, setDetail] = useState(null as DetailData | null);
  const [attempt, setAttempt] = useState(null as Attempt | null);
  const [pending, setPending] = useState('');
  const [question, setQuestion] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [removalPlan, setRemovalPlan] = useState<any>(null);
  const [removalBusy, setRemovalBusy] = useState(false);
  const [removalError, setRemovalError] = useState('');
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true); setError('');
    try {
      const config = await readJson(API + '/config');
      if (version !== loadVersion.current) return;
      const src = config.source || (config.root ? { kind: 'local', path: config.root } : null);
      setSource(src); setRoot(src?.kind === 'github' ? sourceDisplay(src) : src?.path || ''); setScope(config.scope || ''); setDraftRoot(src?.path || ''); setRecent(config.recent || []);
      setRows([]);
      const result = src ? await readJson(API + '/suites', undefined, config.scope) : { rows: [] };
      if (version === loadVersion.current) {
        const initial: Row[] = (result.rows || []).map((row: Row) => ({ ...row, updatedAtState: !row.updatedAt && src?.kind !== 'github' ? 'pending' : 'missing' }));
        setRows(initial);
        // Do not await optional filesystem metadata on the list's critical path.
        if (src?.kind !== 'github') void (async () => {
          const missing = initial.filter(row => !row.updatedAt);
          for (let offset = 0; offset < missing.length; offset += 50) {
            if (version !== loadVersion.current) return;
            const items = missing.slice(offset, offset + 50).map(({ dataset, suite }) => ({ dataset, suite }));
            const keys = new Set(items.map(row => row.dataset + '/' + row.suite));
            setRows(prev => prev.map(row => keys.has(row.dataset + '/' + row.suite) ? { ...row, updatedAtState: 'loading' } : row));
            try {
              const batch = await readJson(API + '/suites/timestamps', { method: 'POST', body: JSON.stringify({ items }) }, config.scope);
              if (version !== loadVersion.current) return;
              const found = new Map<string, any>(batch.results.map((item: any) => [item.dataset + '/' + item.suite, item]));
              setRows(prev => prev.map(row => {
                const item = found.get(row.dataset + '/' + row.suite);
                if (!keys.has(row.dataset + '/' + row.suite) || row.updatedAt) return row;
                return { ...row, updatedAt: item?.updatedAt || null, updatedAtSource: item?.updatedAtSource || null, updatedAtState: item?.error || !item ? 'error' : 'missing', updatedAtError: item?.error || (!item ? 'Timestamp batch response missing suite' : undefined) };
              }));
            } catch (cause: any) {
              if (version !== loadVersion.current) return;
              setRows(prev => prev.map(row => keys.has(row.dataset + '/' + row.suite) && !row.updatedAt ? { ...row, updatedAtState: 'error', updatedAtError: cause.message } : row));
            }
          }
        })();
      }
    } catch (cause: any) { if (version === loadVersion.current) setError(String(cause?.message || cause)); }
    finally { if (version === loadVersion.current) setLoading(false); }
  }, []);
  useEffect(() => { injectCss(); void load(); return () => { loadVersion.current++; }; }, [load]);
  const chooseSource = async (src: DataSource) => {
    if (removalBusy) return;
    await readJson(API + '/config', { method: 'PUT', body: JSON.stringify(src) });
    setSourceOpen(false); setSelected({}); setDetail(null); setAttempt(null); setRemovalPlan(null); setRemovalError('');
    setBench('all'); setModel('all'); setStatus('all'); setVerdict('all'); setQuery(''); setMessage('');
    await load();
  };
  const removeSavedSource = async (picked: DataSource) => {
    const config = await readJson(API + '/saved/remove', { method: 'POST', body: JSON.stringify(picked) });
    setRecent(config.recent || []);
  };
  const previewRemoval = async () => {
    const version = loadVersion.current;
    setRemovalBusy(true); setError(''); setRemovalError('');
    try {
      const plan = await readJson(API + '/suites/remove/preview', { method: 'POST', body: JSON.stringify({ selections: Object.values(selected).map(row => ({ dataset: row.dataset, suite: row.suite })) }) }, scope);
      if (version === loadVersion.current) setRemovalPlan({ ...plan, scope });
    } catch (cause: any) { if (version === loadVersion.current) setError(cause.message); }
    finally { setRemovalBusy(false); }
  };
  const confirmRemoval = async () => {
    if (!removalPlan) return;
    setRemovalBusy(true); setRemovalError('');
    try {
      const result = await readJson(API + '/suites/remove/confirm', { method: 'POST', body: JSON.stringify({ token: removalPlan.token }) }, removalPlan.scope);
      const removed = new Set(result.removed.map((item: Row) => item.dataset + '/' + item.suite));
      setSelected(prev => Object.fromEntries(Object.entries(prev).filter(([key]) => !removed.has(key))));
      setRows(prev => prev.filter(row => !removed.has(row.dataset + '/' + row.suite)));
      setRemovalPlan(null); setMessage(`已移除 ${result.removed.length} 条 suite 记录，原目录已移入 suite-run-trash。`);
      if (result.errors.length) setError(result.errors.map((item: any) => `${item.dataset}/${item.suite}: ${item.error}`).join(' · '));
    } catch (cause: any) { setRemovalError(cause.message); }
    finally { setRemovalBusy(false); }
  };
  const registerSelected = async () => {
    if (!source) return;
    setLoading(true); setError('');
    try {
      for (const row of Object.values(selected) as Row[]) await readJson(API + '/tracking/register', { method: 'POST', body: JSON.stringify({ source, dataset: row.dataset, suite: row.suite, title: [row.model, row.suite].filter(Boolean).join(' · '), reporter: sessionIdOf(ctx, props), followRef: source.kind === 'github' }) });
      setSelected({}); setView('tracking');
    } catch (cause: any) { setError(cause.message); }
    finally { setLoading(false); }
  };
  const toggle = (row: Row) => setSelected(prev => { const key = row.dataset + '/' + row.suite; const next = { ...prev }; if (next[key]) delete next[key]; else next[key] = row; return next; });
  const open = async (row: Row) => {
    setError(''); setPending('');
    try { setDetail(await readJson(API + '/suite?dataset=' + encodeURIComponent(row.dataset) + '&suite=' + encodeURIComponent(row.suite), undefined, scope)); setAttempt(null); }
    catch (cause: any) { setError(String(cause?.message || cause)); }
  };
  const openAttempt = async (task: Task, runId: string) => {
    if (!detail?.row || !runId) return;
    setError(''); setPending(task.taskId);
    try { setAttempt(await readJson(API + '/attempt?dataset=' + encodeURIComponent(detail.row.dataset) + '&suite=' + encodeURIComponent(detail.row.suite) + '&task=' + encodeURIComponent(task.taskId) + '&run=' + encodeURIComponent(runId), undefined, scope)); }
    catch (cause: any) { setError(String(cause?.message || cause)); }
    finally { setPending(''); }
  };
  const send = async (target: 'current' | 'new') => {
    const items = Object.values(selected) as Row[];
    if (!items.length) { setError('先选择 suite'); return; }
    let sessionId = sessionIdOf(ctx, props);
    if (target === 'current' && !sessionId) { setError(dict.currentUnavailable); return; }
    try {
      const body = await readJson(API + '/context', { method: 'POST', body: JSON.stringify({ selections: items.map(item => ({ dataset: item.dataset, suite: item.suite })), question }) }, scope);
      const sessions = get(ctx, 'sessions');
      if (target === 'new') sessionId = await sessions.create(source?.kind === 'local' ? { cwd: root } : {});
      const conversation = sessions.scope(sessionId)?.get?.('conversation');
      if (!conversation?.send) throw new Error(dict.currentUnavailable);
      await conversation.send(body.text);
      setMessage(dict.sent); setError('');
    } catch (cause: any) { setError(String(cause?.message || dict.failed)); }
  };
  const benches = useMemo(() => Array.from(new Set(rows.map(row => row.dataset))).sort(), [rows]);
  const models = useMemo(() => Array.from(new Set(rows.map(row => row.model).filter(Boolean) as string[])).sort(), [rows]);
  const filtered = useMemo(() => rows.filter(row => {
    const needle = query.trim().toLowerCase();
    const hay = (row.dataset + ' ' + (row.model || '') + ' ' + row.suite + ' ' + (row.harness || '')).toLowerCase();
    return (!needle || hay.includes(needle)) && (bench === 'all' || row.dataset === bench) && (model === 'all' || row.model === model) && (status === 'all' || row.status === status) && (verdict === 'all' || (verdict === 'clean' ? row.clean : (row.error || 0) > 0));
  }), [rows, query, bench, model, status, verdict]);
  const groups = useMemo(() => Array.from(new Set(filtered.map(row => row.dataset))).sort().map(name => [name, sortSuites(filtered.filter(row => row.dataset === name), sort)] as [string, Row[]]), [filtered, sort]);
  const filtering = Boolean(query || bench !== 'all' || model !== 'all' || status !== 'all' || verdict !== 'all');
  if (view === 'tracking') return h('div', { className: 'ageval-viewer' },
    h('div', { className: 'ageval-topbar' }, h('div', { className: 'ageval-heading' }, h('h2', null, 'ageval · 追踪中'), h('span', { className: 'ageval-meta' }, '只读实验数据'), h(ActionIcon, { glyph: BrowseIcon, label: '浏览结果', onClick: () => setView('browse') }))),
    h(TrackingPanel, { ctx, props, source, recent }));
  if (attempt) return h(AttemptView, { attempt, onBack: () => { setAttempt(null); setError(''); } });
  if (detail) return h(DetailView, { data: detail, selected: Boolean(selected[detail.row.dataset + '/' + detail.row.suite]), error, busy: pending ? dict.loading : '', onBack: () => { setDetail(null); setError(''); }, onToggle: () => toggle(detail.row), onAttempt: openAttempt, onTimings: (items: TimingItem[]) => readJson(API + '/timings', { method: 'POST', body: JSON.stringify({ dataset: detail.row.dataset, suite: detail.row.suite, items }) }, scope) });
  return h('div', { className: 'ageval-viewer' },
    h('div', { className: 'ageval-topbar' },
      h('div', { className: 'ageval-heading' }, h('h2', null, dict.title), h('span', { className: 'ageval-meta' }, (loading ? dict.loading + ' · ' : '') + (source?.kind === 'github' ? dict.readOnly : '实验只读 · 可移除 suite 记录') + ' · ' + filtered.length + '/' + rows.length), h(ActionIcon, { glyph: TimeIcon, label: '追踪中', onClick: () => setView('tracking') }), h(ActionIcon, { glyph: RefreshIcon, label: dict.refresh, onClick: () => void load(), disabled: loading })),
      h('div', { className: 'ageval-root-row' },
        h('button', { type: 'button', className: 'ageval-source-display', disabled: removalBusy, onClick: () => setSourceOpen(true), title: source ? sourceDisplay(source) : undefined },
          icon(source?.kind === 'ssh' ? 'terminal' : 'grid'), h('span', null, source ? sourceDisplay(source) : '选择数据源'), icon('chevron')),
        recent.length ? h(Select, { className: 'ageval-recent-select', value: '', placeholder: '最近路径', aria: '最近路径', disabled: loading, onChange: (value: string) => { const item = recent[Number(value)]; if (item) void chooseSource(item).catch((e: Error) => setError(e.message)); }, options: recent.map((item, index) => [String(index), sourceDisplay(item)] as [string, string]) }) : null),
      h(HostInput, { className: 'ageval-search-input', icon: icon('search'), value: query, placeholder: dict.search, 'aria-label': dict.search, onChange: (event: any) => setQuery(event.target.value) }),
      h('div', { className: 'ageval-filter-row' },
        h('div', { className: 'ageval-filter-select' }, h(Select, { value: bench, onChange: setBench, aria: 'Bench', options: [['all', dict.allBenches], ...benches.map(item => [item, benchLabel(item, root)] as [string, string])] })),
        h('div', { className: 'ageval-filter-select' }, h(Select, { value: model, onChange: setModel, aria: 'Model', options: [['all', dict.allModels], ...models.map(item => [item, item] as [string, string])] })),
        h('div', { className: 'ageval-filter-select' }, h(Select, { value: status, onChange: setStatus, aria: 'Status', options: [['all', dict.allStatuses], ...Array.from(new Set(rows.map(item => item.status))).sort().map(item => [item, item] as [string, string])] })),
        h('div', { className: 'ageval-filter-select' }, h(Select, { value: verdict, onChange: setVerdict, aria: 'Result', options: [['all', dict.allVerdicts], ['clean', dict.clean], ['error', dict.hasErrors]] })),
        filtering ? h(Button, { quiet: true, onClick: () => { setQuery(''); setBench('all'); setModel('all'); setStatus('all'); setVerdict('all'); } }, dict.clear) : null)),
    !root ? h('div', { className: 'ageval-empty' }, dict.noRoot) : h('div', { className: 'ageval-scroll' }, loading && !rows.length ? h('div', { className: 'ageval-empty' }, dict.loading) : groups.length ? h(SuiteTable, { groups, root, selected, onToggle: toggle, onOpen: open, sort, onSort: setSort }) : h('div', { className: 'ageval-empty' }, dict.empty)),
    h(Banner, { error, message }),
    h('div', { className: 'ageval-composer' },
      h('input', { className: 'ageval-control', value: question, placeholder: dict.question, onChange: (event: any) => setQuestion(event.target.value), onKeyDown: (event: any) => { if (event.key === 'Enter') { event.preventDefault(); void send('current'); } } }),
      h('div', { className: 'ageval-composer-actions' },
        h(Button, { quiet: true, onClick: () => setSelectionOpen(true), disabled: !Object.keys(selected).length }, Object.keys(selected).length + ' ' + dict.selected),
        source && source.kind !== 'github' ? h(ActionIcon, { glyph: TrashIcon, label: '移除已选 suite 记录', disabled: loading || removalBusy || !Object.keys(selected).length || Object.keys(selected).length > 24, onClick: () => void previewRemoval() }) : null,
        h(ActionIcon, { glyph: TimeIcon, label: '登记追踪', onClick: () => void registerSelected(), disabled: loading || !Object.keys(selected).length }),
        h(ActionIcon, { glyph: SendIcon, label: dict.send, onClick: () => void send('current'), disabled: loading || !Object.keys(selected).length }),
        h(ActionIcon, { glyph: PlusIcon, label: dict.newSession + '并分析', onClick: () => void send('new'), disabled: loading || !Object.keys(selected).length }))),
    removalPlan ? h('div', { className: 'ageval-modal-backdrop', onClick: () => { if (!removalBusy) setRemovalPlan(null); }, onKeyDown: (event: any) => { if (event.key === 'Escape' && !removalBusy) setRemovalPlan(null); } },
      h('div', { className: 'ageval-modal', role: 'dialog', 'aria-modal': true, 'aria-label': '确认移除 suite 记录', onClick: (event: any) => event.stopPropagation() },
        h('div', { className: 'ageval-modal-head' }, h('h3', null, `移除 ${removalPlan.items.length} 条 suite 记录？`)),
        h('div', { className: 'ageval-delete-description' }, h('p', null, sourceDisplay(removalPlan.source)), h('p', null, '仅将以下 suite-run 目录移至同级 suite-run-trash。共享 attempt、轨迹、task 文件和追踪历史均保留。此操作不会停止进程。确认在 2 分钟后过期。')),
        h('div', { className: 'ageval-modal-list' }, removalPlan.items.map((item: any) => h('div', { key: item.dataset + '/' + item.suite, className: 'ageval-removal-item' }, h('strong', null, item.dataset + '/' + item.suite), h('span', { className: 'ageval-meta' }, item.status), h('div', { className: 'ageval-subline', title: item.path }, item.path)))),
        h(Banner, { error: removalError }),
        h('div', { className: 'ageval-modal-foot' }, h(Button, { autoFocus: true, disabled: removalBusy, onClick: () => setRemovalPlan(null) }, '取消'), h(Button, { accent: true, disabled: removalBusy, onClick: () => void confirmRemoval() }, removalBusy ? '移除中…' : '确认移除')))) : null,
    sourceOpen ? h(SourcePicker, { source, recent, onChoose: chooseSource, onRemove: removeSavedSource, onClose: () => setSourceOpen(false) }) : null,
    selectionOpen ? h('div', { className: 'ageval-modal-backdrop', role: 'presentation', onClick: () => setSelectionOpen(false) }, h('div', { className: 'ageval-modal', role: 'dialog', 'aria-modal': true, onClick: (event: any) => event.stopPropagation() },
      h('div', { className: 'ageval-modal-head' }, h('h3', null, dict.selected + ' ' + dict.suites), h(Button, { quiet: true, onClick: () => setSelectionOpen(false), label: '关闭' }, '×')),
      h('div', { className: 'ageval-modal-list' }, (Object.entries(selected) as [string, Row][]).map(([key, row]) => h('div', { key, className: 'ageval-selected-row' }, h('span', { className: 'ageval-task-id' }, key), h(ScoreRing, { value: row.passRate }), h(Button, { quiet: true, onClick: () => toggle(row) }, '取消')))),
      h('div', { className: 'ageval-modal-foot' }, h(Button, { accent: true, onClick: () => setSelectionOpen(false) }, '完成')))) : null);
}
function title(): string { return dict.title; }
const pluginName = 'ageval-viewer';
const inject = ['slots', 'locale', 'sidebarRightTabs', 'sessions'];
function apply(ctx: any): void {
  injectCss();
  const tabs = get(ctx, 'sidebarRightTabs');
  const slots = get(ctx, 'slots');
  try { ctx.locale?.register?.(NS, { zh, en: zh }); } catch { /* locale is optional */ }
  // The settings page is useful without the sidebar tab, so it registers first.
  if (slots) ctx.effect(() => slots.inject('settings.section', () => slots.register({
    name: 'settings.section',
    id: 'ageval-viewer',
    order: 60,
    locale: NS,
    label: () => 'ageval 评测追踪',
  }, () => h(SettingsPage, null))));
  if (!tabs || !slots) return;
  ctx.effect(() => tabs.register({ id: TAB_ID, kind: 'fstack.ageval', title, guide: [{ id: TAB_ID, order: 32, title, description: () => dict.guide }] }));
  ctx.effect(() => slots.inject('sidebar.right.pane.tab', () => slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, (slotProps: any) => h(App, { ctx, props: slotProps }))));
}
export { pluginName as name, inject, apply };
export default { name: pluginName, inject, apply };
