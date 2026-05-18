import { StatusBar } from 'expo-status-bar';
import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  DiffsThemeNames,
  FileContents,
  HunkSeparators,
  LineDiffTypes,
} from '@pierre/diffs/react';
import type { FileDiffOptions, SelectedLineRange } from '@pierre/diffs';
import { FileDiff, UnresolvedFile, factory } from './react-native-pierre';

// Option-shape aliases sourced from @pierre/diffs so we don't redeclare unions.
type DiffOptions = FileDiffOptions<unknown>;
type DiffStyle = NonNullable<DiffOptions['diffStyle']>;
type DiffIndicators = NonNullable<DiffOptions['diffIndicators']>;
type Overflow = NonNullable<DiffOptions['overflow']>;
type HunkSep = Exclude<HunkSeparators, 'custom'>;
type ThemeMode = 'Auto' | 'Light' | 'Dark';

// ─── Bridge helper ───────────────────────────────────────────────────────────

const diffMeta = (
  oldName: string,
  oldContents: string,
  newName: string,
  newContents: string,
) =>
  factory(
    '@pierre/diffs',
    'parseDiffFromFile',
    { name: oldName, contents: oldContents },
    { name: newName, contents: newContents },
  );

const resolveTheme = (
  mode: ThemeMode,
  explicit: DiffsThemeNames,
): NonNullable<DiffOptions['theme']> =>
  mode === 'Auto'
    ? { light: 'pierre-light', dark: 'pierre-dark' }
    : mode === 'Dark'
      ? 'pierre-dark'
      : explicit;

// ─── File contents ───────────────────────────────────────────────────────────

const UTILS_BEFORE = `export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
`;
const UTILS_AFTER = `export function clamp(value: number, min: number, max: number) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number) {
  return a * (1 - t) + b * t;
}

export function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
`;

const MAIN_RS_BEFORE = `fn main() {
    let name = "world";
    println!("Hello, {}!", name);
}
`;
const MAIN_RS_AFTER = `use std::env;

fn main() {
    let name = env::args()
        .nth(1)
        .unwrap_or_else(|| "world".to_string());
    println!("Hello, {}!", name);
}
`;

const TASK_SUMMARY_BEFORE = `import type { Task } from './types';

export function summarize(tasks: Task[]) {
  const total = tasks.length;
  const done = tasks.filter(t => t.status === 'done').length;
  const open = tasks.filter(t => t.status === 'open').length;
  return {
    total,
    done,
    open,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function summaryLine(tasks: Task[]) {
  const s = summarize(tasks);
  return \`\${s.done}/\${s.total} done\`;
}
`;
const TASK_SUMMARY_AFTER = `import type { Task } from './types';

export function summarize(tasks: Task[]) {
  const total = tasks.length;
  let done = 0;
  let open = 0;
  let failed = 0;
  for (const task of tasks) {
    if (task.status === 'done') done++;
    else if (task.status === 'open') open++;
    else if (task.status === 'failed') failed++;
  }
  return {
    total,
    done,
    open,
    failed,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function summaryLine(tasks: Task[]) {
  const s = summarize(tasks);
  return \`\${s.done}/\${s.total} done (\${s.percent}%)\`;
}
`;

const CACHE_GO_BEFORE = `package cache

import "sync"

type Cache struct {
    mu    sync.Mutex
    items map[string]any
}

func (c *Cache) Get(key string) any {
    c.mu.Lock()
    defer c.mu.Unlock()
    return c.items[key]
}
`;
const CACHE_GO_AFTER = `package cache

import "sync"

type Cache struct {
    mu    sync.RWMutex
    items map[string]any
}

func (c *Cache) Get(key string) (any, bool) {
    c.mu.RLock()
    defer c.mu.RUnlock()
    v, ok := c.items[key]
    return v, ok
}

func (c *Cache) Set(key string, value any) {
    c.mu.Lock()
    defer c.mu.Unlock()
    c.items[key] = value
}
`;

const LONG_BEFORE = Array.from({ length: 60 }, (_, i) => {
  if (i === 4) return 'const VERSION = "0.1.0";';
  if (i === 24) return '  return total / values.length;';
  if (i === 44) return '  console.log("done");';
  return `// line ${i + 1}`;
}).join('\n');
const LONG_AFTER = Array.from({ length: 60 }, (_, i) => {
  if (i === 4) return 'const VERSION = "0.2.0";';
  if (i === 24) return '  return values.reduce((a, b) => a + b, 0) / values.length;';
  if (i === 44) return '  console.info("done");';
  return `// line ${i + 1}`;
}).join('\n');

const AUTH_SESSION_BASE = `export type Session = {
  id: string;
  userId: string;
  expiresAt: number;
};

export function isExpired(session: Session) {
<<<<<<< current
  return session.expiresAt <= Date.now();
}
=======
  return session.expiresAt < Date.now();
}

export function needsRefresh(session: Session, leeway = 60_000) {
  return session.expiresAt - Date.now() < leeway;
}
>>>>>>> incoming
`;

const AUTH_PY_BEFORE = `def login(username, password):
    user = find_user(username)
    if not user:
        return None
    if user.password == password:
        return user
    return None
`;
const AUTH_PY_AFTER = `def login(username: str, password: str):
    user = find_user(username)
    if user is None:
        return None
    if verify_password(password, user.password_hash):
        return user
    return None
`;

const INDEX_HTML_BEFORE = `<!doctype html>
<html>
  <head>
    <title>App</title>
  </head>
  <body>
    <h1>Hello</h1>
  </body>
</html>
`;
const INDEX_HTML_AFTER = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>App</title>
  </head>
  <body>
    <h1>Hello, world</h1>
  </body>
</html>
`;

const SELECTION_BEFORE = Array.from({ length: 50 }, (_, i) => `// line ${i + 1}`).join('\n');
const SELECTION_AFTER = Array.from({ length: 50 }, (_, i) => {
  if (i === 22) return '// line 23 — updated';
  if (i >= 31 && i <= 40) return `// line ${i + 1} — updated`;
  return `// line ${i + 1}`;
}).join('\n');

const STYLES_CSS_BEFORE = `.card {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  padding: 16px;
  background: #fff;
  border-radius: 8px;
}
`;
const STYLES_CSS_AFTER = `.card {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px;
  padding: 16px;
  background: var(--card-bg, #fff);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}
`;

const EXAMPLE_CSS_BEFORE = `.pizza {
  display: flex;
  justify-content: center;
}
`;
const EXAMPLE_CSS_AFTER = `.pizza {
  display: flex;
}
`;

// ─── Pre-built diff descriptors (stable across renders) ──────────────────────

const DIFF_LAYOUT = diffMeta('utils.ts', UTILS_BEFORE, 'code_utils.ts', UTILS_AFTER);
const DIFF_THEME = diffMeta('main.rs', MAIN_RS_BEFORE, 'main.rs', MAIN_RS_AFTER);
const DIFF_STYLES = diffMeta('task-summary.ts', TASK_SUMMARY_BEFORE, 'task-summary.ts', TASK_SUMMARY_AFTER);
const DIFF_FONTS = diffMeta('cache.go', CACHE_GO_BEFORE, 'cache.go', CACHE_GO_AFTER);
const DIFF_HUNKS = diffMeta('task-summary.ts', LONG_BEFORE, 'task-summary.ts', LONG_AFTER);
const DIFF_HEADER = diffMeta('Button.tsx', UTILS_BEFORE, 'Button.tsx', UTILS_AFTER);
const DIFF_ANNOT_PY = diffMeta('auth.py', AUTH_PY_BEFORE, 'auth.py', AUTH_PY_AFTER);
const DIFF_ANNOT_HTML = diffMeta('index.html', INDEX_HTML_BEFORE, 'index.html', INDEX_HTML_AFTER);
const DIFF_ACCEPT = diffMeta('greet.ts', UTILS_BEFORE, 'greet.ts', UTILS_AFTER);
const DIFF_ACCEPT_UNDONE = diffMeta('greet.ts', UTILS_BEFORE, 'greet.ts', UTILS_BEFORE);
const DIFF_SELECTION = diffMeta('app.ts', SELECTION_BEFORE, 'app.ts', SELECTION_AFTER);
const DIFF_TOKEN = diffMeta('styles.css', STYLES_CSS_BEFORE, 'styles.css', STYLES_CSS_AFTER);

// ─── UI primitives ───────────────────────────────────────────────────────────

const Chip = ({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) => (
  <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
    <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
  </Pressable>
);

const Row = ({ children }: { children: React.ReactNode }) => (
  <View style={styles.row}>{children}</View>
);

/** Collapsible card. Children mount on first open and stay mounted thereafter
 *  (toggled via display) so re-opens don't pay the WebView cold-start cost. */
const Section = ({
  num,
  title,
  blurb,
  defaultOpen = false,
  children,
}: {
  num: number;
  title: string;
  blurb?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const everOpenedRef = useRef(defaultOpen);
  if (open) everOpenedRef.current = true;
  return (
    <View style={styles.section}>
      <Pressable onPress={() => setOpen(o => !o)} style={styles.sectionHeader}>
        <Text style={styles.sectionNum}>{String(num).padStart(2, '0')}</Text>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionToggle}>{open ? '−' : '+'}</Text>
      </Pressable>
      {blurb && <Text style={styles.sectionBlurb}>{blurb}</Text>}
      {everOpenedRef.current && (
        <View style={[styles.sectionBody, !open && styles.hidden]}>{children}</View>
      )}
    </View>
  );
};

// ─── Section demos ───────────────────────────────────────────────────────────

const MODES: readonly ThemeMode[] = ['Auto', 'Light', 'Dark'];
const THEMES: readonly DiffsThemeNames[] = ['pierre-light', 'pierre-dark'];
const INDICATORS: readonly DiffIndicators[] = ['bars', 'classic', 'none'];
const SEPARATORS: readonly { label: string; value: HunkSep | 'custom-css' }[] = [
  { label: 'Line Info', value: 'line-info' },
  { label: 'Line Info Basic', value: 'line-info-basic' },
  { label: 'Metadata', value: 'metadata' },
  { label: 'Simple', value: 'simple' },
  { label: 'Custom CSS', value: 'custom-css' },
];
const CUSTOM_HUNK_CSS = `:host {
  --diffs-hunk-separator-bg: #fef3c7;
  --diffs-hunk-separator-fg: #92400e;
  --diffs-hunk-separator-border: #f59e0b;
}`;

function LayoutDemo() {
  const [diffStyle, setDiffStyle] = useState<DiffStyle>('split');
  const options = useMemo<DiffOptions>(() => ({ diffStyle }), [diffStyle]);
  return (
    <>
      <Row>
        <Chip label="Split" active={diffStyle === 'split'} onPress={() => setDiffStyle('split')} />
        <Chip label="Stacked" active={diffStyle === 'unified'} onPress={() => setDiffStyle('unified')} />
      </Row>
      <FileDiff fileDiff={DIFF_LAYOUT} options={options} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function ThemeDemo() {
  const [theme, setTheme] = useState<DiffsThemeNames>('pierre-light');
  const [mode, setMode] = useState<ThemeMode>('Light');
  const options = useMemo<DiffOptions>(
    () => ({ theme: resolveTheme(mode, theme) }),
    [theme, mode],
  );
  return (
    <>
      <Row>
        {THEMES.map(t => (
          <Chip key={t} label={String(t)} active={theme === t} onPress={() => setTheme(t)} />
        ))}
      </Row>
      <Row>
        {MODES.map(m => (
          <Chip key={m} label={m} active={mode === m} onPress={() => setMode(m)} />
        ))}
      </Row>
      <FileDiff fileDiff={DIFF_THEME} options={options} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function StylesDemo() {
  const [indicator, setIndicator] = useState<DiffIndicators>('bars');
  const [wordAlt, setWordAlt] = useState(false);
  const [backgrounds, setBackgrounds] = useState(true);
  const [wrapping, setWrapping] = useState(false);
  const [lineNumbers, setLineNumbers] = useState(true);
  const options = useMemo<DiffOptions>(
    () => ({
      diffIndicators: indicator,
      lineDiffType: (wordAlt ? 'word-alt' : 'word') satisfies LineDiffTypes,
      disableBackground: !backgrounds,
      overflow: (wrapping ? 'wrap' : 'scroll') satisfies Overflow,
      disableLineNumbers: !lineNumbers,
    }),
    [indicator, wordAlt, backgrounds, wrapping, lineNumbers],
  );
  return (
    <>
      <Row>
        {INDICATORS.map(i => (
          <Chip key={i} label={i} active={indicator === i} onPress={() => setIndicator(i)} />
        ))}
      </Row>
      <Row>
        <Chip label="Word-Alt" active={wordAlt} onPress={() => setWordAlt(v => !v)} />
        <Chip label="Backgrounds" active={backgrounds} onPress={() => setBackgrounds(v => !v)} />
        <Chip label="Wrapping" active={wrapping} onPress={() => setWrapping(v => !v)} />
        <Chip label="Line Numbers" active={lineNumbers} onPress={() => setLineNumbers(v => !v)} />
      </Row>
      <FileDiff fileDiff={DIFF_STYLES} options={options} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function FontsDemo() {
  const [berkeley, setBerkeley] = useState(true);
  const [size, setSize] = useState<14 | 20>(14);
  const options = useMemo<DiffOptions>(() => {
    const family = berkeley
      ? '"Berkeley Mono", ui-monospace, Menlo, monospace'
      : 'ui-monospace, Menlo, monospace';
    return {
      unsafeCSS: `:host { --diffs-font-family: ${family}; --diffs-font-size: ${size}px; }`,
    };
  }, [berkeley, size]);
  return (
    <>
      <Row>
        <Chip label="Berkeley Mono" active={berkeley} onPress={() => setBerkeley(v => !v)} />
      </Row>
      <Row>
        <Chip label="14px" active={size === 14} onPress={() => setSize(14)} />
        <Chip label="20px" active={size === 20} onPress={() => setSize(20)} />
      </Row>
      <FileDiff fileDiff={DIFF_FONTS} options={options} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function HunkSeparatorsDemo() {
  const [choice, setChoice] = useState<HunkSep | 'custom-css'>('line-info');
  const options = useMemo<DiffOptions>(() => {
    if (choice === 'custom-css') {
      return { hunkSeparators: 'simple', unsafeCSS: CUSTOM_HUNK_CSS };
    }
    return { hunkSeparators: choice };
  }, [choice]);
  return (
    <>
      <Row>
        {SEPARATORS.map(s => (
          <Chip key={s.value} label={s.label} active={choice === s.value} onPress={() => setChoice(s.value)} />
        ))}
      </Row>
      <FileDiff fileDiff={DIFF_HUNKS} options={options} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function CustomHeaderDemo() {
  const [variant, setVariant] = useState<'metadata' | 'custom'>('metadata');
  const [viewed, setViewed] = useState(false);
  return (
    <>
      <Row>
        <Chip label="Metadata" active={variant === 'metadata'} onPress={() => setVariant('metadata')} />
        <Chip label="Custom header" active={variant === 'custom'} onPress={() => setVariant('custom')} />
        <Chip label="Viewed" active={viewed} onPress={() => setViewed(v => !v)} />
      </Row>
      {variant === 'custom' && (
        <View style={styles.headerCard}>
          <Text style={styles.headerTitle}>Button.tsx</Text>
          <Text style={styles.headerMeta}>{viewed ? '✓ Viewed' : 'Mark as viewed'}</Text>
        </View>
      )}
      <FileDiff fileDiff={DIFF_HEADER} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function ConflictsDemo() {
  const [mode, setMode] = useState<ThemeMode>('Auto');
  const file = useMemo<FileContents>(
    () => ({ name: 'auth-session.ts', contents: AUTH_SESSION_BASE }),
    [],
  );
  const options = useMemo(
    () => ({ theme: resolveTheme(mode, 'pierre-light') }),
    [mode],
  );
  return (
    <>
      <Row>
        {MODES.map(m => (
          <Chip key={m} label={m} active={mode === m} onPress={() => setMode(m)} />
        ))}
      </Row>
      <UnresolvedFile file={file} options={options} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function AnnotationsDemo() {
  const [resolved, setResolved] = useState(false);
  const [reply, setReply] = useState('');
  return (
    <>
      <FileDiff fileDiff={DIFF_ANNOT_PY} disableWorkerPool style={styles.demoBox} />
      <View style={styles.commentCard}>
        <View style={styles.commentHead}>
          <Text style={styles.commentAuthor}>Amadeus</Text>
          <Text style={styles.commentTime}>2 hours ago</Text>
        </View>
        <Text style={styles.commentBody}>
          Add type hints here — and consider hashing the password before comparison.
        </Text>
        {!resolved ? (
          <>
            <TextInput
              value={reply}
              onChangeText={setReply}
              placeholder="Add reply..."
              style={[styles.input, styles.commentInput]}
            />
            <Pressable onPress={() => setResolved(true)} style={styles.commentButton}>
              <Text style={styles.commentButtonText}>Resolve</Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.commentResolved}>✓ Resolved</Text>
        )}
      </View>
      <View style={styles.demoSpacer}>
        <FileDiff fileDiff={DIFF_ANNOT_HTML} disableWorkerPool style={styles.demoBox} />
      </View>
    </>
  );
}

function AcceptRejectDemo() {
  // "Undo" reverts the file → diff against itself = no changes. "Keep" leaves
  // the original change in place. Demonstrates the visual effect of accepting
  // or rejecting a suggested edit.
  const [decision, setDecision] = useState<'pending' | 'kept' | 'undone'>('pending');
  const diff = decision === 'undone' ? DIFF_ACCEPT_UNDONE : DIFF_ACCEPT;
  return (
    <>
      <Row>
        <Chip label="Reset" active={decision === 'pending'} onPress={() => setDecision('pending')} />
        <Chip label="Keep" active={decision === 'kept'} onPress={() => setDecision('kept')} />
        <Chip label="Undo" active={decision === 'undone'} onPress={() => setDecision('undone')} />
      </Row>
      {decision !== 'pending' && (
        <Text style={[styles.statusLine, decision === 'kept' ? styles.statusKept : styles.statusUndone]}>
          {decision === 'kept' ? '✓ Change kept' : '↺ Change undone'}
        </Text>
      )}
      <FileDiff fileDiff={diff} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

const SELECTION_PRESETS = [
  { label: 'None', value: null },
  { label: 'Line 23', value: { start: 23, end: 23 } },
  { label: 'Lines 32-41', value: { start: 32, end: 41 } },
] satisfies readonly { label: string; value: SelectedLineRange | null }[];

function LineSelectionDemo() {
  const [index, setIndex] = useState(0);
  const options = useMemo<DiffOptions>(() => ({ enableLineSelection: true }), []);
  return (
    <>
      <Row>
        {SELECTION_PRESETS.map((p, i) => (
          <Chip key={p.label} label={p.label} active={index === i} onPress={() => setIndex(i)} />
        ))}
      </Row>
      <FileDiff
        fileDiff={DIFF_SELECTION}
        options={options}
        selectedLines={SELECTION_PRESETS[index]!.value}
        disableWorkerPool
        style={styles.demoBox}
      />
    </>
  );
}

function TokenHoverDemo() {
  return (
    <>
      <Text style={styles.note}>
        On the web, hover CSS properties, values, and at-rules for info-rich tooltips.
        Bridge callbacks are async, so live token events aren't wired in the React Native preview.
      </Text>
      <FileDiff fileDiff={DIFF_TOKEN} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

function ArbitraryDemo() {
  const [before, setBefore] = useState(EXAMPLE_CSS_BEFORE);
  const [after, setAfter] = useState(EXAMPLE_CSS_AFTER);
  const meta = useMemo(
    () => diffMeta('example.css', before, 'example.css', after),
    [before, after],
  );
  return (
    <>
      <Text style={styles.label}>example.css (before)</Text>
      <TextInput
        value={before}
        onChangeText={setBefore}
        multiline
        style={[styles.input, styles.textarea]}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={styles.label}>example.css (after)</Text>
      <TextInput
        value={after}
        onChangeText={setAfter}
        multiline
        style={[styles.input, styles.textarea]}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <FileDiff fileDiff={meta} disableWorkerPool style={styles.demoBox} />
    </>
  );
}

// ─── Root ────────────────────────────────────────────────────────────────────

function Screen() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}
    >
      <Text style={styles.brand}>react-native-pierre-demo</Text>
      <Text style={styles.h1}>A diff rendering library</Text>
      <Text style={styles.lede}>
        @pierre/diffs rendered inside React Native via a WebView bridge.
      </Text>

      <Section num={1} defaultOpen title="Diff layout styles" blurb="Choose from stacked (unified) or split (side-by-side).">
        <LayoutDemo />
      </Section>
      <Section num={2} title="Adapts to any Shiki theme" blurb="Components automatically adapt to blend in with your theme selection.">
        <ThemeDemo />
      </Section>
      <Section num={3} title="Choose how changes are styled" blurb="Bars, classic +/–, or none. Toggle inline word highlighting, backgrounds, wrap, and line numbers.">
        <StylesDemo />
      </Section>
      <Section num={4} title="Bring your own fonts" blurb="@pierre/diffs adapts to any font-family, size, and feature settings.">
        <FontsDemo />
      </Section>
      <Section num={5} title="Custom hunk separators" blurb="Swap between built-in hunk separator styles and a CSS-only custom variant.">
        <HunkSeparatorsDemo />
      </Section>
      <Section num={6} title="Custom headers" blurb="Lightweight metadata header or a fully custom header in the data-diffs-header shell.">
        <CustomHeaderDemo />
      </Section>
      <Section num={7} title="Merge conflict resolution UI" blurb="A dedicated diff primitive treats current and incoming sections as structured changes.">
        <ConflictsDemo />
      </Section>
      <Section num={8} title="Comments & Annotations" blurb="A flexible annotation framework for injecting line comments and third-party content.">
        <AnnotationsDemo />
      </Section>
      <Section num={9} title="Accept/Reject Changes" blurb="Toggle the change between kept and undone — the diff reflects the chosen state.">
        <AcceptRejectDemo />
      </Section>
      <Section num={10} title="Line selection" blurb="Turn on with enableLineSelection: true. Drive selections programmatically.">
        <LineSelectionDemo />
      </Section>
      <Section num={11} title="Token Hover" blurb="Attach hover callbacks to individual syntax tokens via onTokenEnter / onTokenLeave.">
        <TokenHoverDemo />
      </Section>
      <Section num={12} title="Diff arbitrary files" blurb="Pass any two files and get a diff between them. Edit either side to see it update.">
        <ArbitraryDemo />
      </Section>
    </ScrollView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Screen />
    </SafeAreaProvider>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fafafa' },
  scroll: { paddingHorizontal: 12 },
  brand: { fontSize: 12, fontWeight: '600', color: '#666', letterSpacing: 0.4, paddingHorizontal: 4 },
  h1: { marginTop: 4, fontSize: 30, fontWeight: '700', color: '#0a0a0a', paddingHorizontal: 4 },
  lede: { marginTop: 6, fontSize: 15, lineHeight: 21, color: '#555', paddingHorizontal: 4, marginBottom: 8 },

  section: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#eee',
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sectionNum: { fontSize: 11, fontWeight: '600', color: '#9aa0a6', letterSpacing: 1 },
  sectionTitle: { fontSize: 17, fontWeight: '600', color: '#0a0a0a', flex: 1 },
  sectionToggle: { fontSize: 20, fontWeight: '400', color: '#9aa0a6', lineHeight: 20 },
  sectionBlurb: { marginTop: 2, fontSize: 13, lineHeight: 18, color: '#666' },
  sectionBody: { marginTop: 10 },
  hidden: { display: 'none' },

  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: '#0a0a0a', borderColor: '#0a0a0a' },
  chipText: { fontSize: 12, color: '#333' },
  chipTextActive: { color: '#fff' },

  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    backgroundColor: '#fff',
    color: '#0a0a0a',
  },
  textarea: { height: 110, textAlignVertical: 'top', fontFamily: 'Menlo' },
  label: { marginTop: 6, marginBottom: 3, fontSize: 11, color: '#666', fontWeight: '500' },
  note: { fontSize: 12, color: '#666', marginBottom: 6 },

  demoBox: { marginTop: 6 },
  demoSpacer: { marginTop: 16 },

  headerCard: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#f4f4f5',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { fontSize: 13, fontWeight: '600', color: '#0a0a0a' },
  headerMeta: { fontSize: 11, color: '#71717a' },

  commentCard: {
    marginTop: 8,
    padding: 12,
    backgroundColor: '#f4f4f5',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  commentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  commentAuthor: { fontSize: 13, fontWeight: '600', color: '#0a0a0a' },
  commentTime: { fontSize: 11, color: '#71717a' },
  commentBody: { marginTop: 4, fontSize: 13, color: '#3f3f46' },
  commentInput: { marginTop: 8 },
  commentButton: {
    marginTop: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#0a0a0a',
  },
  commentButtonText: { color: '#fff', fontSize: 12, fontWeight: '500' },
  commentResolved: { marginTop: 6, fontSize: 11, color: '#16a34a', fontWeight: '500' },

  statusLine: { marginTop: 4, fontSize: 12, fontWeight: '500' },
  statusKept: { color: '#16a34a' },
  statusUndone: { color: '#dc2626' },
});
