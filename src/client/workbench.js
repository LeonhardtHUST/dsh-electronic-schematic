/**
 * React view for the schematic workbench.
 *
 * The bundle factory receives React from the page module table; this module
 * never imports React or any Harness Client package itself. Styles use the
 * host theme tokens and stay inside the page (no document.body writes).
 */
import { listCrossingReview } from './crossing-review.js';
import { readReviewPng } from './review-image.js';
import { LOGIC_STYLES } from '../core/logic-styles.js';
import {
  ACTIVATION_VALUES,
  BACKEND_VALUES,
  POWER_CONTEXTS,
  POWER_OVERRIDES,
  PRESET_NAMES,
  READER_MODE_VALUES,
  READER_THINKING_VALUES,
  ROLE_IMAGE_ROLES,
  ROLE_NAMES,
  authoredIrText,
  buildCrossingConfirmation,
  buildExecutionConfirmRequest,
  buildExecutionRenderRequest,
  buildPowerOptions,
  buildPowerPresentation,
  buildPresetOptions,
  buildReaderOptions,
  buildRenderOptions,
  buildRoleOptions,
  buildSaveSettingsOptions,
  buildSchematicRequest,
  executionExpiryText,
  executionGrantExpired,
  logicInstanceIds,
  mediaTypeForFileName,
  normalizeImageAttachment,
  parseIrText,
  pickDefaultSessionId,
  pickSessionRows,
  readExecutionGrant,
  resultDownloads,
  settingsConfigOf,
} from './helpers.js';

const CSS = `
.ses-page{display:flex;flex-direction:column;gap:16px;padding:24px;min-height:100%;box-sizing:border-box;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:13px;line-height:1.5}
.ses-head{display:flex;flex-direction:column;gap:6px}
.ses-title{margin:0;font-size:18px;font-weight:600}
.ses-subtitle{margin:0;color:var(--dsw-alias-label-secondary)}
.ses-bar{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px}
.ses-field{display:flex;flex-direction:column;gap:4px;min-width:180px}
.ses-field>span{font-size:12px;color:var(--dsw-alias-label-secondary)}
.ses-field--grow{flex:1 1 320px}
.ses-select,.ses-input,.ses-textarea,.ses-prompt{box-sizing:border-box;width:100%;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:7px 10px;font:inherit}
.ses-textarea{min-height:220px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;white-space:pre}
.ses-prompt{min-height:72px;resize:vertical}
.ses-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;align-items:start}
.ses-card{display:flex;flex-direction:column;gap:12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-1);padding:14px}
.ses-cardHead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.ses-cardTitle{margin:0;font-size:14px;font-weight:600}
.ses-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px}
.ses-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ses-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);padding:6px 12px;font:inherit;cursor:pointer}
.ses-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.ses-btn:disabled{opacity:.45;cursor:default}
.ses-btn--primary{border-color:var(--dsw-alias-brand-primary,var(--dsw-alias-border-l2));color:var(--dsw-alias-brand-primary,inherit)}
.ses-btn--danger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.ses-btn--busy{opacity:.7}
.ses-status{display:inline-flex;align-items:center;gap:6px;min-height:24px;color:var(--dsw-alias-label-secondary)}
.ses-status[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}
.ses-status[data-tone="busy"]{color:var(--dsw-alias-state-warn-primary,var(--dsw-alias-label-primary))}
.ses-status[data-tone="ok"]{color:var(--dsw-alias-state-success-primary)}
.ses-details{border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md);padding:0 12px}
.ses-details>summary{cursor:pointer;padding:8px 0;font-weight:600}
.ses-settingsGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;padding-bottom:12px}
.ses-check{display:flex;align-items:center;gap:8px;min-height:34px}
.ses-result{max-height:420px;overflow:auto;margin:0;padding:10px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;white-space:pre-wrap;word-break:break-word}
.ses-error{color:var(--dsw-alias-state-error-primary);white-space:pre-wrap;margin:0}
.ses-warn{color:var(--dsw-alias-state-warn-primary,var(--dsw-alias-label-primary));margin:0;font-size:12px}
.ses-crossing{display:flex;flex-direction:column;gap:8px;margin:0;padding:12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);min-inline-size:0;overflow-wrap:anywhere}
.ses-crossing>legend{padding:0 4px;font-weight:600}
.ses-confirm{display:flex;flex-direction:column;gap:10px;padding:12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2)}
.ses-confirm .ses-cardTitle{font-size:13px}
.ses-confirm-facts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 12px;margin:0}
.ses-confirm-facts>dt{color:var(--dsw-alias-label-secondary)}
.ses-confirm-facts>dd{margin:0;overflow-wrap:anywhere}
.ses-hash{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;word-break:break-all}
.ses-observation{margin:0;padding-inline-start:18px}
.ses-observation p{margin:0}
.ses-preview{display:block;max-width:100%;height:auto;margin:0 auto;background:var(--dsw-alias-bg-layer-2);border-radius:var(--dsw-radius-md)}
.ses-review-image{max-height:360px;overflow:auto;max-width:100%;border:.5px solid var(--dsw-alias-border-l2)}
.ses-review-image>img{display:block;max-width:100%;height:auto}
.ses-review-image>img[data-scale="native"]{max-width:none}
.ses-empty{margin:0;color:var(--dsw-alias-label-tertiary);padding:12px 0}
.ses-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:960px){.ses-grid{grid-template-columns:minmax(0,1fr)}.ses-page{padding:16px}}
@media (prefers-reduced-motion:reduce){.ses-btn,.ses-status{transition:none}}
`;

const OVERRIDE_LABELS = {
  supply_pins: 'powerField.supply_pins',
  supply_rails: 'powerField.supply_rails',
  ground_references: 'powerField.ground_references',
  power_domain_labels: 'powerField.power_domain_labels',
  external_pullups: 'powerField.external_pullups',
};

const OVERRIDE_OPTION_KEYS = {
  auto: 'powerAuto',
  show: 'powerShow',
  hide: 'powerHide',
  'hide-with-note': 'hideWithNote',
  inline: 'inline',
  separate: 'separate',
};

const EMPTY_CROSSING_DRAFT = Object.freeze({ crossingId: '', resolution: '', note: '' });
const TEXT_BACKENDS = ['svg', 'circuitikz', 'schemdraw'];
const TEXT_EXAMPLE =
  'schematic-passive/1\ncircuit RC\nref GND\nV1 VIN GND 10 V\nR1 VIN VOUT 100 Ohm\nC1 VOUT GND 1e-7 F';
const DOCUMENT_ACTIONS = new Set([
  'draw_text',
  'reader',
  'role',
  'validate',
  'confirm_crossing',
  'report',
  'components_csv',
  'erc',
  'simulate',
  'netlist',
  'render',
  'render_execute',
]);

const POWER_PRESENTATION_OVERRIDES = [
  'supply_pins',
  'supply_rails',
  'ground_references',
  'power_domain_labels',
  'external_pullups',
];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

function downloadResult({ filename, mimeType, text, bytes }) {
  const blob = new Blob([bytes ?? text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // Let the browser consume the download URL before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function crossingObservation(h, t, crossing) {
  const fields = [
    ['crossingCoordinates', crossing.xy?.join(', ')],
    ['crossingWires', [crossing.wireA, crossing.wireB].filter(Boolean).join(' / ')],
    ['crossingGeometry', crossing.geometry],
    ['crossingDot', crossing.dot],
    ['crossingBridge', crossing.bridge],
    ['crossingReason', crossing.reason],
  ];
  return h(
    'div',
    { key: 'observation', className: 'ses-crossing-evidence' },
    h('strong', null, t('crossingRecordedObservation')),
    h(
      'ul',
      { className: 'ses-observation' },
      ...fields
        .filter(([, value]) => value)
        .map(([label, value]) => h('li', { key: label }, `${t(label)}: ${value}`)),
      ...crossing.questions.map(({ question, alternatives, resolvingEvidence }, index) =>
        h(
          'li',
          { key: `question-${index}` },
          question === undefined ? null : h('p', null, question),
          alternatives.length === 0
            ? null
            : h('p', null, `${t('crossingAlternatives')}: ${alternatives.join(' / ')}`),
          resolvingEvidence === undefined
            ? null
            : h('p', null, `${t('crossingResolvingEvidence')}: ${resolvingEvidence}`),
        ),
      ),
    ),
  );
}

function errorText(t, error) {
  const code = error?.code ?? 'generic';
  const key = `error.${code}`;
  const text = t(key);
  if (text !== key) return text;
  return `${String(code)}: ${String(error?.message ?? '')}`;
}

/**
 * @param {{React: object, commands: object}} deps
 * @returns {{Workbench: Function, WorkbenchIcon: Function}}
 */
export function createWorkbench({ React, commands }) {
  const h = React.createElement;
  const selectAllSessions = (state) => state;

  function useLabel(props) {
    return typeof props?.t === 'function' ? props.t : (key) => key;
  }

  function WorkbenchIcon(props) {
    const size = Number(props?.size) > 0 ? Number(props.size) : 20;
    return h(
      'svg',
      {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: false,
      },
      h('path', { d: 'M3 6h6l2 3h10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }),
      h('path', { d: 'M6 14h4' }),
      h('circle', { cx: 15.5, cy: 14, r: 1.6 }),
      h('path', { d: 'M15.5 12.4V10' }),
    );
  }

  function Workbench(props) {
    const t = useLabel(props);
    const listState = props.useSessions(selectAllSessions);
    const rows = React.useMemo(() => pickSessionRows(listState), [listState]);
    const [sessionId, setSessionId] = React.useState('');
    const [irText, setIrText] = React.useState('');
    const [authorText, setAuthorText] = React.useState('');
    const [authorBackend, setAuthorBackend] = React.useState('svg');
    const [authorReplace, setAuthorReplace] = React.useState(false);
    const [authorAdopted, setAuthorAdopted] = React.useState(false);
    const authorTooLarge =
      authorText.length > 16 * 1024 || new TextEncoder().encode(authorText).length > 16 * 1024;
    const [logicInstances, setLogicInstances] = React.useState(null);
    const [examples, setExamples] = React.useState([]);
    const [result, setResult] = React.useState(null);
    const [busy, setBusy] = React.useState(null);
    const [copied, setCopied] = React.useState(false);
    const [attachment, setAttachment] = React.useState(null);
    const [settings, setSettings] = React.useState({
      preset: '',
      backend: '',
      powerContext: '',
      overrides: {},
      logicStyles: {},
      readerPrompt: '',
      readerGoal: '',
      modelKey: '',
      effort: '',
      role: ROLE_NAMES[0],
      maxImages: 1,
    });
    const [profile, setProfile] = React.useState({
      persistence: '',
      writable: false,
      config: {},
      note: '',
    });
    const [saveNote, setSaveNote] = React.useState('');
    const [crossingDraft, setCrossingDraft] = React.useState(EMPTY_CROSSING_DRAFT);
    const [crossingReview, setCrossingReview] = React.useState(null);
    const [execution, setExecution] = React.useState(null);
    const [executionNote, setExecutionNote] = React.useState('');
    // Invalidates an in-flight confirm request when the dialog is canceled or replaced.
    const executionGeneration = React.useRef(0);
    const [reviewImage, setReviewImage] = React.useState(null);
    const reviewImageGeneration = React.useRef(0);
    const clearReviewImage = React.useCallback(() => {
      reviewImageGeneration.current++;
      setReviewImage(null);
    }, []);
    // Synchronous generation changes fence already-started commands and file reads,
    // including when the same session ID or identical editor text is restored later.
    const scope = React.useRef({ sessionId: '', session: 0, document: 0, author: 0 });
    const switchSession = React.useCallback(
      (id) => {
        if (id === scope.current.sessionId) return;
        scope.current.sessionId = id;
        scope.current.session++;
        scope.current.document++;
        setSessionId(id);
        setAuthorText('');
        setAuthorBackend('svg');
        setAuthorReplace(false);
        setAuthorAdopted(false);
        setAttachment(null);
        setResult(null);
        setSaveNote('');
        executionGeneration.current++;
        setExecution(null);
        setExecutionNote('');
        clearReviewImage();
      },
      [clearReviewImage],
    );
    const resetCrossingReview = React.useCallback(
      (review = null) => {
        setCrossingReview(review);
        setCrossingDraft(EMPTY_CROSSING_DRAFT);
        clearReviewImage();
      },
      [clearReviewImage],
    );
    const replaceIrText = React.useCallback(
      (text, review = null) => {
        scope.current.document++;
        executionGeneration.current++;
        setExecution(null);
        setExecutionNote('');
        setIrText(text);
        setLogicInstances(null);
        resetCrossingReview(review);
      },
      [resetCrossingReview],
    );
    const activeReview =
      crossingReview?.sessionId === sessionId && crossingReview.text === irText
        ? crossingReview
        : null;
    const reviewedCrossings = activeReview?.crossings ?? [];
    const selectedCrossing = reviewedCrossings.find(({ id }) => id === crossingDraft.crossingId);
    // A grant belongs to the document that produced it and dies with a session or edit.
    const activeExecution =
      execution !== null &&
      execution.sessionId === sessionId &&
      execution.document === scope.current.document
        ? execution
        : null;

    React.useEffect(() => {
      resetCrossingReview();
      setLogicInstances(null);
    }, [sessionId, resetCrossingReview]);

    const instanceIds = React.useMemo(() => logicInstanceIds(irText), [irText]);
    const instanceDraft =
      logicInstances?.sessionId === sessionId && logicInstances?.text === irText
        ? logicInstances
        : null;
    const instanceId = instanceDraft?.id ?? '';
    const instanceStyles = instanceDraft?.styles;
    const pickInstance = (id) => {
      if (id !== '' && !instanceIds.includes(id)) return;
      setLogicInstances({ sessionId, text: irText, id, styles: instanceStyles });
    };
    const changeInstanceStyle = (choice) => {
      if (
        !instanceIds.includes(instanceId) ||
        (choice !== '' && !Object.hasOwn(LOGIC_STYLES, choice))
      )
        return;
      const styles = new Map(instanceStyles);
      if (choice) styles.set(instanceId, choice);
      else styles.delete(instanceId);
      setLogicInstances({ sessionId, text: irText, id: instanceId, styles });
    };

    React.useEffect(() => {
      if (rows.length === 0) {
        if (sessionId !== '') switchSession('');
        return;
      }
      if (!rows.some((row) => row.id === sessionId)) {
        switchSession(pickDefaultSessionId(rows) ?? '');
      }
    }, [rows, sessionId, switchSession]);

    const commandsReady = typeof commands?.execute === 'function';
    const busyRef = React.useRef(false);
    const update = (patch) => setSettings((current) => ({ ...current, ...patch }));
    const updateProfile = (key, value) =>
      setProfile((current) => ({ ...current, config: { ...current.config, [key]: value } }));
    const updateOverride = (key, value) =>
      setSettings((current) => ({
        ...current,
        overrides: { ...current.overrides, [key]: value },
      }));

    const run = React.useCallback(
      async (action, request, extraAttachments) => {
        if (busyRef.current || sessionId !== scope.current.sessionId) return;
        if (!commandsReady) {
          setResult({
            action,
            ok: false,
            error: { code: 'REMOTE_UNAVAILABLE', message: 'The command Remote is unavailable' },
          });
          return;
        }
        const origin = { ...scope.current };
        busyRef.current = true;
        setAuthorReplace(false);
        setAuthorAdopted(false);
        if (action === 'draw_text') setResult(null);
        setBusy(action);
        setCopied(false);
        setExecutionNote('');
        if (action === 'validate') resetCrossingReview();
        let response;
        try {
          response = await commands.execute(sessionId, request, extraAttachments);
        } catch (error) {
          response = {
            ok: false,
            error: { code: 'REMOTE_FAILED', message: String(error?.message ?? error) },
          };
        }
        busyRef.current = false;
        setBusy(null);
        if (
          origin.session !== scope.current.session ||
          (DOCUMENT_ACTIONS.has(action) && origin.document !== scope.current.document) ||
          (action === 'draw_text' && origin.author !== scope.current.author)
        )
          return;
        if (!response.ok) {
          if (action === 'save_settings') setSaveNote('');
          setResult({ action, ok: false, error: response.error });
          return;
        }
        setResult({ action, ok: true, data: response.data });
        if (action === 'examples') {
          setExamples(Array.isArray(response.data.examples) ? response.data.examples : []);
        }
        if (action === 'report' && response.data !== undefined) {
          setResult({ action, ok: true, data: response.data });
        }
        if (
          action === 'reader' &&
          response.data.noDiagram !== true &&
          response.data.ir !== undefined
        ) {
          replaceIrText(JSON.stringify(response.data.ir, null, 2));
        }
        if (action === 'confirm_crossing' && response.data.revision_state !== undefined) {
          const state = response.data.revision_state;
          replaceIrText(JSON.stringify({ ...state.ir, revision_state: state }, null, 2));
        }
        if (action === 'validate' && response.data.revision_state !== undefined) {
          const nextIr = {
            ...(response.data.ir ?? response.data.revision_state.ir),
            revision_state: response.data.revision_state,
          };
          const text = JSON.stringify(nextIr, null, 2);
          replaceIrText(
            text,
            response.data.valid === true
              ? { sessionId, text, crossings: listCrossingReview(nextIr) }
              : null,
          );
        }
        if (action === 'settings') {
          setProfile({
            persistence: String(response.data.persistence ?? ''),
            writable: response.data.writable === true,
            config: settingsConfigOf(response.data),
            note: String(response.data.note ?? ''),
          });
        }
        if (action === 'save_settings' && response.data.saved === true) {
          setProfile((current) => ({
            ...current,
            persistence: String(response.data.persistence ?? current.persistence),
            config: { ...current.config, ...settingsConfigOf(response.data) },
            writable: response.data.writable ?? true,
          }));
          setSaveNote(String(response.data.persistence ?? 'profile'));
        }
      },
      [commands, sessionId, replaceIrText, resetCrossingReview],
    );

    const failLocal = (action, code, message) =>
      setResult({ action, ok: false, error: { code, message } });

    const runWithIr = (action, options) => {
      const parsed = parseIrText(irText);
      if (!parsed.ok) {
        setResult({ action, ok: false, error: parsed.error });
        return;
      }
      const request = buildSchematicRequest({ action, ir: parsed.ir, options });
      void run(action, request);
    };

    const confirmCrossing = () => {
      if (activeReview === null) {
        failLocal('confirm_crossing', 'IR_REVISION_REQUIRED', t('crossingRevisionRequired'));
        return;
      }
      if (selectedCrossing === undefined) {
        failLocal('confirm_crossing', 'IR_EVIDENCE_REQUIRED', t('crossingEvidenceRequired'));
        return;
      }
      const parsed = parseIrText(irText);
      if (!parsed.ok) {
        setResult({ action: 'validate', ok: false, error: parsed.error });
        return;
      }
      const confirmation = buildCrossingConfirmation(parsed.ir.revision_state, crossingDraft);
      if (!confirmation.ok) {
        const messageKey =
          confirmation.code === 'IR_REVISION_REQUIRED'
            ? 'crossingRevisionRequired'
            : 'crossingEvidenceRequired';
        failLocal('confirm_crossing', confirmation.code, t(messageKey));
        return;
      }
      void run(
        'confirm_crossing',
        buildSchematicRequest({
          action: 'confirm_crossing',
          ir: parsed.ir,
          options: { crossingConfirmation: confirmation.value },
        }),
      );
    };

    const powerPresentation = () =>
      buildPowerPresentation({
        context: settings.powerContext,
        overrides: settings.overrides,
      });

    const handleRole = () => {
      const parsed = parseIrText(irText);
      const needsImage = ROLE_IMAGE_ROLES.includes(settings.role);
      if (needsImage && attachment === null) {
        failLocal('role', 'IMAGE_REQUIRED', t('roleNeedsImage'));
        return;
      }
      const options = buildRoleOptions({
        role: settings.role,
        goal: settings.readerGoal.trim(),
        ir: parsed.ok ? parsed.ir : undefined,
        maxImages: Number(settings.maxImages),
      });
      if (options === undefined) {
        failLocal('role', 'INVALID_REQUEST', t('role'));
        return;
      }
      void run(
        'role',
        buildSchematicRequest({ action: 'role', options }),
        attachment === null ? [] : [attachment],
      );
    };

    const renderSelection = () =>
      buildRenderOptions({
        preset: settings.preset,
        backend: settings.backend,
        powerPresentation: powerPresentation(),
        logicStyles: settings.logicStyles,
        logicInstanceIds: instanceIds,
        logicInstanceStyles: instanceStyles,
      });

    // Step one: ask the Host for a one-time grant. Nothing executes here.
    const requestExecution = async () => {
      if (!commandsReady) {
        failLocal('render_execute', 'REMOTE_UNAVAILABLE', t('error.REMOTE_UNAVAILABLE'));
        return;
      }
      if (busyRef.current || sessionId !== scope.current.sessionId) return;
      const parsed = parseIrText(irText);
      if (!parsed.ok) {
        setResult({ action: 'render_execute', ok: false, error: parsed.error });
        return;
      }
      const built = buildExecutionConfirmRequest({ ir: parsed.ir, options: renderSelection() });
      if (!built.ok) {
        failLocal('render_execute', built.error.code, built.error.message);
        return;
      }
      const origin = {
        sessionId,
        session: scope.current.session,
        document: scope.current.document,
        generation: ++executionGeneration.current,
      };
      busyRef.current = true;
      setAuthorReplace(false);
      setAuthorAdopted(false);
      setBusy('confirm_execution');
      setCopied(false);
      setExecutionNote('');
      setExecution({ status: 'asking', ...origin });
      let response;
      try {
        response = await commands.execute(sessionId, built.request);
      } catch (error) {
        response = {
          ok: false,
          error: { code: 'REMOTE_FAILED', message: String(error?.message ?? error) },
        };
      }
      busyRef.current = false;
      setBusy(null);
      if (
        origin.generation !== executionGeneration.current ||
        origin.session !== scope.current.session ||
        origin.document !== scope.current.document
      )
        return;
      if (!response.ok) {
        setExecution({ status: 'error', ...origin, error: response.error });
        return;
      }
      const read = readExecutionGrant(response.data);
      if (!read.ok) {
        setExecution({ status: 'error', ...origin, error: read.error });
        return;
      }
      setExecution({
        status: 'ready',
        ...origin,
        grant: read.grant,
        backend: read.backend,
        source_sha256: read.source_sha256,
        topology_fingerprint: read.topology_fingerprint,
        expires_at: read.expires_at,
        ir: parsed.ir,
        options: built.options,
      });
    };

    const cancelExecution = () => {
      if (activeExecution === null) return;
      executionGeneration.current++;
      const note = activeExecution.status === 'error' ? '' : t('executionCanceled');
      setExecution(null);
      setExecutionNote(note);
    };

    // Step two: only the explicit confirmation sends the grant.
    const executeGrantedRender = () => {
      if (activeExecution?.status !== 'ready') return;
      if (executionGrantExpired(activeExecution.grant)) {
        setExecution({ ...activeExecution, status: 'expired' });
        return;
      }
      const built = buildExecutionRenderRequest({
        ir: activeExecution.ir,
        options: activeExecution.options,
        grant: activeExecution.grant,
      });
      executionGeneration.current++;
      setExecution(null);
      setExecutionNote('');
      if (!built.ok) {
        failLocal('render_execute', built.error.code, built.error.message);
        return;
      }
      void run('render_execute', built.request);
    };

    const logicStyleLabel = (value) =>
      t(
        { ieee: 'logicStyleIeee', iec: 'logicStyleIec', gbt: 'logicStyleGbt' }[value] ??
          'logicStyleInherit',
      );
    const handlers = {
      validate: () => runWithIr('validate', { includePreset: true, includePower: true }),
      report: () => runWithIr('report'),
      components_csv: () => runWithIr('components_csv'),
      erc: () => runWithIr('erc', { context: 'engineering_schematic' }),
      simulate: () => runWithIr('simulate', { analysis: 'op' }),
      netlist: () => runWithIr('netlist'),
      render_execute: () => void requestExecution(),
      render: () => runWithIr('render', renderSelection()),
      draw_text: () => {
        if (authorTooLarge || !authorText.trim()) return;
        void run(
          'draw_text',
          buildSchematicRequest({
            action: 'draw_text',
            options: { text: authorText, backend: authorBackend },
          }),
        );
      },
      preset: () =>
        void run('preset', {
          action: 'preset',
          options: buildPresetOptions({ preset: settings.preset }),
        }),
      power: () => {
        const options = buildPowerOptions({
          context: settings.powerContext,
          overrides: settings.overrides,
        });
        void run('power', { action: 'power', options });
      },
      settings: () => void run('settings', { action: 'settings' }),
      save_settings: () =>
        void run('save_settings', {
          action: 'save_settings',
          options: buildSaveSettingsOptions(profile.config),
        }),
      catalog: () => void run('catalog', { action: 'catalog' }),
      route: () => void run('route', { action: 'route' }),
      status: () => void run('status', { action: 'status' }),
      activate: () => void run('activate', { action: 'activate' }),
      deactivate: () => void run('deactivate', { action: 'deactivate' }),
      examples: () => void run('examples', { action: 'examples' }),
      confirm_crossing: confirmCrossing,
      role: handleRole,
      reader: () => {
        const prompt = settings.readerPrompt.trim();
        if (prompt === '') {
          failLocal('reader', 'INVALID_REQUEST', t('readerPromptPlaceholder'));
          return;
        }
        if (attachment === null) {
          failLocal('reader', 'IMAGE_REQUIRED', t('readerImageHint'));
          return;
        }
        const [provider, model] = settings.modelKey.split('\u0000');
        const options = buildReaderOptions({
          goal: settings.readerGoal,
          config: { provider, model, reasoningEffort: settings.effort },
          maxImages: Number(settings.maxImages),
        });
        const request = buildSchematicRequest({
          action: 'reader',
          prompt,
          options,
        });
        void run('reader', request, [attachment]);
      },
    };

    const catalogModels = Array.isArray(resultCatalogModels(result))
      ? resultCatalogModels(result)
      : [];
    const effortOptions = catalogEffortOptions(catalogModels, settings.modelKey);
    const profileText = (key) =>
      typeof profile.config[key] === 'string' ? profile.config[key] : '';
    const profileField = (label, id, key) =>
      field(label, id, profileText(key), (value) => updateProfile(key, value));
    const profileSelect = (label, id, key, values) =>
      selectField(
        label,
        id,
        values,
        profileText(key),
        (value) => updateProfile(key, value),
        (value) => (value === '' ? t('notSet') : value),
        true,
      );
    const profileCheckbox = (label, id, key) =>
      h(
        'label',
        { className: 'ses-check', htmlFor: id },
        h('input', {
          id,
          type: 'checkbox',
          checked: profile.config[key] === true,
          onChange: (event) => updateProfile(key, event.target.checked),
        }),
        h('span', null, label),
      );
    const persistenceText =
      profile.persistence === 'profile'
        ? t('persistedProfile')
        : profile.persistence === 'job-local'
          ? t('persistedJobLocal')
          : t('notLoaded');

    const downloads = React.useMemo(
      () => (result?.ok ? resultDownloads(result.action, result.data) : []),
      [result],
    );
    const downloadLabels = {
      preview: 'downloadPreview',
      source: 'downloadSource',
      artifact: 'downloadArtifact',
      receipt: 'downloadReceipt',
      ir: 'downloadAuthoredIr',
      result: 'download',
    };
    const svgPreview =
      result?.ok &&
      (result.action === 'render' || result.action === 'draw_text') &&
      typeof result.data.svg === 'string' &&
      result.data.svg.trim() !== ''
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.data.svg)}`
        : undefined;
    const resultText =
      result === null ? '' : JSON.stringify(result.ok ? result.data : result.error, null, 2);
    const disabled = busy !== null || sessionId === '' || !commandsReady;
    const statusTone =
      busy !== null ? 'busy' : result?.ok === false ? 'error' : result === null ? 'idle' : 'ok';
    const statusLabel =
      busy !== null
        ? t('busy')
        : result === null
          ? t('ready')
          : result.ok === false
            ? t('actionFailed')
            : t('actionDone');

    const editIr = (text) => {
      replaceIrText(text);
      setResult(null);
    };
    const editAuthor = (value, setValue) => {
      scope.current.author++;
      setAuthorReplace(false);
      setAuthorAdopted(false);
      setValue(value);
      setResult((current) => (current?.action === 'draw_text' ? null : current));
    };
    const candidateIr =
      result?.ok && result.action === 'draw_text' ? authoredIrText(result.data) : undefined;
    const authorFeedback =
      busy === 'draw_text'
        ? t('textAuthoringBusy')
        : authorTooLarge
          ? t('textAuthoringTooLarge')
          : result?.action !== 'draw_text'
            ? ''
            : !result.ok
              ? errorText(t, result.error)
              : t(authorAdopted ? 'textAuthoringAdopted' : 'textAuthoringReady');
    const onImport = async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file === undefined) return;
      const origin = ++scope.current.document;
      try {
        const text = await file.text();
        if (origin === scope.current.document) editIr(text);
      } catch (error) {
        if (origin === scope.current.document)
          failLocal('import', 'IR_EMPTY', String(error?.message ?? error));
      }
    };

    const onPickReviewImage = async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || !activeReview || !selectedCrossing) return;
      const generation = ++reviewImageGeneration.current;
      const current = () => generation === reviewImageGeneration.current;
      setReviewImage({ generation, status: 'loading' });
      try {
        const png = await readReviewPng(file);
        if (!current()) return;
        const url = await readFileAsDataUrl(png);
        if (!current()) return;
        if (!/^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(url))
          throw new Error('Invalid image URL');
        setReviewImage({ generation, status: 'ready', url, nativeScale: false });
      } catch {
        if (current()) setReviewImage({ generation, status: 'invalid' });
      }
    };
    const onPickImage = async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file === undefined) return;
      const origin = ++scope.current.document;
      setAttachment(null);
      setResult(null);
      try {
        const dataUrl = await readFileAsDataUrl(file);
        if (origin !== scope.current.document) return;
        const normalized = normalizeImageAttachment({
          base64: dataUrl,
          mediaType: file.type || mediaTypeForFileName(file.name),
          name: file.name,
        });
        if (!normalized.ok) {
          setResult({ action: 'reader', ok: false, error: normalized.error });
          return;
        }
        setAttachment(normalized.attachment);
      } catch (error) {
        if (origin !== scope.current.document) return;
        setResult({
          action: 'reader',
          ok: false,
          error: { code: 'IMAGE_EMPTY', message: String(error?.message ?? error) },
        });
      }
    };

    const onCopy = async () => {
      try {
        await navigator.clipboard.writeText(resultText);
        setCopied(true);
      } catch {
        setCopied(false);
      }
    };

    const onPickExample = (event) => {
      const index = Number(event.target.value);
      const example = examples[index];
      if (example !== undefined && example.ir !== undefined) {
        editIr(JSON.stringify(example.ir, null, 2));
      }
      event.target.value = '';
    };

    const actionButton = (name, labelKey, extraClass) =>
      h(
        'button',
        {
          type: 'button',
          className: `ses-btn${extraClass ? ` ${extraClass}` : ''}`,
          disabled,
          onClick: handlers[name],
          'aria-busy': busy === name ? 'true' : undefined,
          'data-action': name,
        },
        t(labelKey),
      );

    const executionDialog = () => {
      if (activeExecution === null) return null;
      const status = activeExecution.status;
      const grant = status === 'ready' || status === 'expired' ? activeExecution.grant : undefined;
      const expired = grant !== undefined && executionGrantExpired(grant);
      const facts =
        grant === undefined
          ? []
          : [
              ['executionBackend', grant.backend],
              ['executionSourceHash', grant.source_sha256],
              ['executionTopologyFingerprint', grant.topology_fingerprint],
              ['executionExpiresAt', executionExpiryText(grant.expires_at)],
            ];
      const canConfirm = status === 'ready' || status === 'expired';
      return h(
        'section',
        {
          className: 'ses-confirm',
          role: 'dialog',
          'aria-modal': false,
          'aria-labelledby': 'ses-execution-confirm-title',
          'data-execution': status,
        },
        h(
          'div',
          { className: 'ses-cardHead' },
          h(
            'h3',
            { id: 'ses-execution-confirm-title', className: 'ses-cardTitle' },
            t('executionConfirmTitle'),
          ),
          h('span', { className: 'ses-hint' }, t('executionConfirmHint')),
        ),
        status === 'asking'
          ? h('p', { role: 'status', className: 'ses-hint' }, t('executionRequesting'))
          : null,
        status === 'error'
          ? h(
              'div',
              { role: 'alert' },
              h('p', { className: 'ses-error' }, errorText(t, activeExecution.error)),
              h(
                'p',
                { className: 'ses-hint' },
                `${t('errorCode')}: ${String(activeExecution.error?.code ?? '')}`,
              ),
            )
          : null,
        facts.length === 0
          ? null
          : h(
              'dl',
              { className: 'ses-confirm-facts' },
              ...facts.flatMap(([label, value]) => [
                h('dt', { key: `${label}-label` }, t(label)),
                h(
                  'dd',
                  {
                    key: `${label}-value`,
                    className: label === 'executionExpiresAt' ? undefined : 'ses-hash',
                  },
                  String(value),
                ),
              ]),
            ),
        expired ? h('p', { role: 'alert', className: 'ses-warn' }, t('executionExpired')) : null,
        canConfirm && !expired
          ? h('p', { className: 'ses-warn', role: 'note' }, t('executionGrantWarning'))
          : null,
        h(
          'div',
          { className: 'ses-row' },
          canConfirm
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'ses-btn ses-btn--primary',
                  disabled: expired || busy !== null,
                  onClick: executeGrantedRender,
                  'data-action': 'execution_confirm',
                },
                t('executionConfirm'),
              )
            : null,
          status === 'error' || expired
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'ses-btn',
                  disabled: busy !== null,
                  onClick: () => void requestExecution(),
                  'data-action': 'execution_renew',
                },
                t('executionRenew'),
              )
            : null,
          h(
            'button',
            {
              type: 'button',
              className: 'ses-btn',
              onClick: cancelExecution,
              'data-action': 'execution_cancel',
            },
            status === 'error' ? t('executionDismiss') : t('executionCancel'),
          ),
        ),
      );
    };

    return h(
      'section',
      { className: 'ses-page', 'aria-label': t('title'), 'data-panel': 'schematic-workbench' },
      h('style', null, CSS),
      h(
        'header',
        { className: 'ses-head' },
        h('h1', { className: 'ses-title' }, t('title')),
        h('p', { className: 'ses-subtitle' }, t('subtitle')),
      ),
      h(
        'div',
        { className: 'ses-bar' },
        h(
          'label',
          { className: 'ses-field' },
          h('span', null, t('session')),
          rows.length === 0
            ? h('span', { className: 'ses-empty' }, t('noSession'))
            : h(
                'select',
                {
                  className: 'ses-select',
                  value: sessionId,
                  onChange: (event) => switchSession(event.target.value),
                  disabled: busy !== null,
                  'aria-label': t('session'),
                },
                rows.map((row) =>
                  h(
                    'option',
                    { key: row.id, value: row.id },
                    `${row.title}${row.running ? ' •' : ''}`,
                  ),
                ),
              ),
        ),
        h(
          'div',
          {
            className: 'ses-status',
            role: 'status',
            'aria-live': 'polite',
            'data-tone': statusTone,
          },
          statusLabel,
        ),
        h('span', { className: 'ses-hint' }, t('sessionHint')),
      ),
      h(
        'details',
        { className: 'ses-details' },
        h('summary', null, t('textAuthoring')),
        h('p', { className: 'ses-hint' }, t('textAuthoringHint')),
        h('textarea', {
          className: 'ses-textarea',
          value: authorText,
          rows: 6,
          placeholder: TEXT_EXAMPLE,
          spellCheck: false,
          'aria-label': t('textAuthoringInput'),
          readOnly: busy !== null,
          onChange: (event) => editAuthor(event.target.value, setAuthorText),
        }),
        h(
          'div',
          { className: 'ses-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'ses-btn',
              disabled: busy !== null || Boolean(authorText),
              onClick: () => editAuthor(TEXT_EXAMPLE, setAuthorText),
              'data-author-action': 'example',
            },
            t('textAuthoringExample'),
          ),
          h(
            'label',
            { className: 'ses-field' },
            h('span', null, t('textAuthoringBackend')),
            h(
              'select',
              {
                className: 'ses-select',
                value: authorBackend,
                disabled: busy !== null,
                onChange: (event) => editAuthor(event.target.value, setAuthorBackend),
                'aria-label': t('textAuthoringBackend'),
              },
              TEXT_BACKENDS.map((backend) =>
                h('option', { key: backend, value: backend }, t(`textAuthoringOutput.${backend}`)),
              ),
            ),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'ses-btn ses-btn--primary',
              disabled: disabled || authorTooLarge || !authorText.trim(),
              'aria-busy': busy === 'draw_text' ? 'true' : undefined,
              onClick: handlers.draw_text,
              'data-action': 'draw_text',
            },
            t('textAuthoringPreview'),
          ),
          h('span', { role: 'status', className: 'ses-hint' }, authorFeedback),
        ),
      ),
      h(
        'div',
        { className: 'ses-grid' },
        h(
          'section',
          { className: 'ses-card', 'aria-labelledby': 'ses-editor-title' },
          h(
            'div',
            { className: 'ses-cardHead' },
            h('h2', { id: 'ses-editor-title', className: 'ses-cardTitle' }, t('editor')),
            h('span', { className: 'ses-hint' }, t('editorHint')),
          ),
          h('textarea', {
            className: 'ses-textarea',
            value: irText,
            placeholder: t('irPlaceholder'),
            'aria-label': t('editor'),
            spellCheck: false,
            readOnly: busy !== null,
            onChange: (event) => editIr(event.target.value),
          }),
          h(
            'div',
            { className: 'ses-row' },
            h(
              'label',
              { className: 'ses-btn' },
              t('importFile'),
              h('input', {
                type: 'file',
                accept: '.json,application/json',
                className: 'ses-sr',
                onChange: onImport,
                disabled: busy !== null,
                'aria-label': t('importFile'),
              }),
            ),
            h(
              'label',
              { className: 'ses-field', style: { minWidth: 160 } },
              h('span', null, t('examples')),
              h(
                'select',
                {
                  className: 'ses-select',
                  defaultValue: '',
                  onChange: onPickExample,
                  disabled: busy !== null || examples.length === 0,
                  'aria-label': t('examples'),
                },
                h(
                  'option',
                  { value: '' },
                  examples.length === 0 ? t('noExamples') : t('examplePlaceholder'),
                ),
                examples.map((example, index) =>
                  h(
                    'option',
                    { key: `${example.name ?? index}`, value: String(index) },
                    String(example.name ?? index),
                  ),
                ),
              ),
            ),
            h(
              'button',
              { type: 'button', className: 'ses-btn', onClick: handlers.examples, disabled },
              t('refresh'),
            ),
          ),
          h(
            'div',
            { className: 'ses-row' },
            actionButton('validate', 'validate', 'ses-btn--primary'),
            actionButton('report', 'report'),
            actionButton('components_csv', 'componentsCsv'),
            actionButton('erc', 'erc'),
            actionButton('simulate', 'simulate'),
            actionButton('netlist', 'netlist'),
            actionButton('render', 'render', 'ses-btn--primary'),
            actionButton('render_execute', 'renderExecute'),
          ),
          executionNote === ''
            ? null
            : h(
                'p',
                { className: 'ses-hint', role: 'status', 'data-execution-note': 'canceled' },
                executionNote,
              ),
          executionDialog(),
          h(
            'fieldset',
            { className: 'ses-crossing', disabled },
            h('legend', null, t('crossingReview')),
            activeReview === null
              ? h('p', { className: 'ses-hint' }, t('crossingRevisionRequired'))
              : reviewedCrossings.length === 0
                ? h('p', { className: 'ses-hint' }, t('crossingNoCandidates'))
                : h(
                    'label',
                    { className: 'ses-field' },
                    h('span', null, t('crossingId')),
                    h(
                      'select',
                      {
                        className: 'ses-select',
                        value: crossingDraft.crossingId,
                        onChange: (event) =>
                          setCrossingDraft({
                            ...EMPTY_CROSSING_DRAFT,
                            crossingId: event.target.value,
                          }),
                        'aria-label': t('crossingId'),
                      },
                      h('option', { value: '' }, t('crossingSelect')),
                      reviewedCrossings.map(({ id }) => h('option', { key: id, value: id }, id)),
                    ),
                  ),
            selectedCrossing === undefined
              ? null
              : [
                  ...(selectedCrossing.reconfirmation
                    ? [
                        h(
                          'p',
                          { key: 'reconfirmation', className: 'ses-hint' },
                          t('crossingReconfirmationHint'),
                        ),
                      ]
                    : []),
                  crossingObservation(h, t, selectedCrossing),
                  h(
                    'section',
                    { key: 'image', 'aria-label': t('crossingReviewImageSection') },
                    h('p', { className: 'ses-hint' }, t('crossingReviewImageHint')),
                    h(
                      'div',
                      { className: 'ses-row' },
                      h(
                        'label',
                        { className: 'ses-btn' },
                        t('crossingReviewImage'),
                        h('input', {
                          type: 'file',
                          className: 'ses-sr',
                          accept: 'image/png,.png',
                          onChange: onPickReviewImage,
                          'aria-label': t('crossingReviewImage'),
                        }),
                      ),
                      reviewImage
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'ses-btn',
                              'data-review-image-action': 'clear',
                              onClick: clearReviewImage,
                            },
                            t('crossingReviewImageClear'),
                          )
                        : null,
                      reviewImage?.status === 'ready'
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'ses-btn',
                              'data-review-image-action': 'scale',
                              onClick: () =>
                                setReviewImage((current) =>
                                  current?.status === 'ready'
                                    ? { ...current, nativeScale: !current.nativeScale }
                                    : current,
                                ),
                            },
                            t(
                              reviewImage.nativeScale
                                ? 'crossingReviewImageFit'
                                : 'crossingReviewImageNative',
                            ),
                          )
                        : null,
                    ),
                    reviewImage?.status === 'loading'
                      ? h('p', { role: 'status' }, t('crossingReviewImageLoading'))
                      : null,
                    reviewImage?.status === 'invalid'
                      ? h('p', { role: 'alert' }, t('crossingReviewImageInvalid'))
                      : null,
                    reviewImage?.status === 'ready'
                      ? h(
                          'div',
                          { className: 'ses-review-image' },
                          h('img', {
                            src: reviewImage.url,
                            alt: t('crossingReviewImageAlt'),
                            'data-scale': reviewImage.nativeScale ? 'native' : 'fit',
                            onError: () => {
                              if (reviewImage.generation === reviewImageGeneration.current)
                                setReviewImage({
                                  generation: reviewImage.generation,
                                  status: 'invalid',
                                });
                            },
                          }),
                        )
                      : null,
                  ),
                  h('p', { key: 'hint', className: 'ses-warn' }, t('crossingIndependentEvidence')),
                  h(
                    'label',
                    { key: 'decision', className: 'ses-field' },
                    h('span', null, t('crossingResolution')),
                    h(
                      'select',
                      {
                        className: 'ses-select',
                        value: crossingDraft.resolution,
                        onChange: (event) =>
                          setCrossingDraft((current) => ({
                            ...current,
                            resolution: event.target.value,
                          })),
                        'aria-label': t('crossingResolution'),
                      },
                      h('option', { value: '' }, t('crossingUndecided')),
                      h('option', { value: 'connected' }, t('crossingConnected')),
                      h('option', { value: 'disconnected' }, t('crossingDisconnected')),
                    ),
                  ),
                  h(
                    'label',
                    { key: 'note', className: 'ses-field' },
                    h('span', null, t('crossingNote')),
                    h('textarea', {
                      className: 'ses-prompt',
                      maxLength: 1000,
                      value: crossingDraft.note,
                      onChange: (event) =>
                        setCrossingDraft((current) => ({ ...current, note: event.target.value })),
                      'aria-label': t('crossingNote'),
                    }),
                  ),
                  h(
                    'button',
                    {
                      key: 'confirm',
                      type: 'button',
                      className: 'ses-btn',
                      disabled: !crossingDraft.resolution || !crossingDraft.note.trim(),
                      onClick: handlers.confirm_crossing,
                      'aria-busy': busy === 'confirm_crossing' ? 'true' : undefined,
                      'data-action': 'confirm_crossing',
                    },
                    t('crossingConfirm'),
                  ),
                ],
          ),
        ),
        h(
          'section',
          { className: 'ses-card', 'aria-labelledby': 'ses-result-title' },
          h(
            'div',
            { className: 'ses-cardHead' },
            h('h2', { id: 'ses-result-title', className: 'ses-cardTitle' }, t('result')),
            h(
              'div',
              { className: 'ses-row' },
              ...downloads.map((file) =>
                h(
                  'button',
                  {
                    key: file.kind,
                    type: 'button',
                    className: 'ses-btn',
                    'data-download': file.kind,
                    onClick: () => downloadResult(file),
                  },
                  t(downloadLabels[file.kind]),
                ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'ses-btn',
                  onClick: onCopy,
                  disabled: result === null,
                },
                copied ? t('copied') : t('copy'),
              ),
            ),
          ),
          result === null ? h('p', { className: 'ses-empty' }, t('empty')) : null,
          result?.ok === false
            ? h(
                'div',
                { role: 'alert' },
                h('p', { className: 'ses-error' }, errorText(t, result.error)),
                h(
                  'p',
                  { className: 'ses-hint' },
                  `${t('errorCode')}: ${String(result.error?.code ?? '')}`,
                ),
              )
            : null,
          result?.ok === true && (result.action === 'reader' || result.action === 'role')
            ? h(
                'p',
                {
                  className: 'ses-warn',
                  'data-reader-outcome':
                    result.action === 'reader' && result.data.noDiagram === true
                      ? 'no-diagram'
                      : 'provisional',
                },
                t(
                  result.action === 'reader' && result.data.noDiagram === true
                    ? 'readerNoDiagram'
                    : 'readerProvisional',
                ),
              )
            : null,
          svgPreview !== undefined
            ? h('img', { className: 'ses-preview', src: svgPreview, alt: t('drawingPreviewAlt') })
            : null,
          candidateIr !== undefined && !authorAdopted
            ? h(
                'div',
                { className: 'ses-row' },
                h('span', { className: 'ses-hint' }, t('textAuthoringAdoptHint')),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'ses-btn',
                    disabled,
                    onClick: () => {
                      if (irText.trim() && !authorReplace) {
                        setAuthorReplace(true);
                        return;
                      }
                      replaceIrText(candidateIr);
                      setAuthorAdopted(true);
                      setAuthorReplace(false);
                    },
                    'data-author-action': 'adopt',
                  },
                  t(
                    authorReplace
                      ? 'textAuthoringConfirm'
                      : irText.trim()
                        ? 'textAuthoringAdopt'
                        : 'textAuthoringUse',
                  ),
                ),
                authorReplace
                  ? h(
                      'button',
                      {
                        type: 'button',
                        className: 'ses-btn',
                        disabled,
                        onClick: () => setAuthorReplace(false),
                        'data-author-action': 'cancel',
                      },
                      t('textAuthoringCancel'),
                    )
                  : null,
              )
            : null,
          authorAdopted && candidateIr !== undefined
            ? h('p', { role: 'status', className: 'ses-hint' }, t('textAuthoringAdopted'))
            : null,
          result === null ? null : h('pre', { className: 'ses-result' }, resultText),
        ),
      ),
      h(
        'details',
        { className: 'ses-details' },
        h('summary', null, t('advanced')),
        h(
          'div',
          { className: 'ses-settingsGrid' },
          selectField(
            t('presetLabel'),
            'ses-preset',
            PRESET_NAMES,
            settings.preset,
            (value) => update({ preset: value }),
            (value) => (value === '' ? t('presetDefault') : value),
            true,
          ),
          ...[
            ['category', 'logicStyleCategory'],
            ['and', 'logicStyleAnd'],
            ['or', 'logicStyleOr'],
          ].map(([key, label]) =>
            selectField(
              t(label),
              `ses-logic-style-${key}`,
              Object.keys(LOGIC_STYLES),
              settings.logicStyles[key] ?? '',
              (value) => update({ logicStyles: { ...settings.logicStyles, [key]: value } }),
              logicStyleLabel,
              true,
            ),
          ),
          h('p', { className: 'ses-hint' }, t('logicStyleNote')),
          instanceIds.length > 0
            ? selectField(
                t('logicInstanceRef'),
                'ses-logic-instance-ref',
                instanceIds,
                instanceId,
                pickInstance,
                (value) => (value === '' ? t('logicInstanceChoose') : value),
                true,
              )
            : null,
          instanceId
            ? selectField(
                t('logicInstanceStyle'),
                'ses-logic-instance-style',
                Object.keys(LOGIC_STYLES),
                instanceStyles?.get(instanceId) ?? '',
                changeInstanceStyle,
                logicStyleLabel,
                true,
              )
            : null,
          instanceIds.length > 0 ? h('p', { className: 'ses-hint' }, t('logicInstanceNote')) : null,
          field(
            t('backend'),
            'ses-backend',
            settings.backend,
            (value) => update({ backend: value }),
            t('backendDefault'),
          ),
          selectField(
            t('powerContext'),
            'ses-power-context',
            POWER_CONTEXTS,
            settings.powerContext,
            (value) => update({ powerContext: value }),
            (value) => (value === '' ? t('contextDefault') : value),
            true,
          ),
          ...POWER_PRESENTATION_OVERRIDES.map((key) =>
            selectField(
              `${t('powerOverrides')}: ${t(OVERRIDE_LABELS[key])}`,
              `ses-power-${key}`,
              POWER_OVERRIDES[key],
              settings.overrides[key] ?? 'auto',
              (value) => updateOverride(key, value),
              (label) => OVERRIDE_OPTION_KEYS[label] ?? label,
            ),
          ),
        ),
        h(
          'div',
          { className: 'ses-row' },
          actionButton('preset', 'preset'),
          actionButton('power', 'power'),
          actionButton('status', 'status'),
          actionButton('activate', 'activate'),
          actionButton('deactivate', 'deactivate', 'ses-btn--danger'),
          actionButton('catalog', 'catalog'),
          actionButton('route', 'route'),
        ),
        h(
          'div',
          { className: 'ses-settingsGrid', style: { marginTop: 12 } },
          selectField(
            t('model'),
            'ses-model',
            catalogModels.map((model) => model.key),
            settings.modelKey,
            (value) => update({ modelKey: value, effort: '' }),
            (label) =>
              catalogModels.find((model) => model.key === label)?.label ?? t('selectModel'),
            true,
          ),
          selectField(
            t('effort'),
            'ses-effort',
            effortOptions,
            settings.effort,
            (value) => update({ effort: value }),
            (value) => (value === '' ? t('selectEffort') : value),
            true,
          ),
          selectField(
            t('role'),
            'ses-role',
            ROLE_NAMES,
            settings.role,
            (value) => update({ role: value }),
            (value) => t(`role.${value}`),
          ),
        ),
        h(
          'div',
          { className: 'ses-field ses-field--grow', style: { paddingBottom: 12 } },
          h('span', null, t('readerPrompt')),
          h('textarea', {
            className: 'ses-prompt',
            value: settings.readerPrompt,
            placeholder: t('readerPromptPlaceholder'),
            'aria-label': t('readerPrompt'),
            onChange: (event) => update({ readerPrompt: event.target.value }),
          }),
          h('span', null, t('readerGoal')),
          h('input', {
            className: 'ses-input',
            value: settings.readerGoal,
            'aria-label': t('readerGoal'),
            onChange: (event) => update({ readerGoal: event.target.value }),
          }),
        ),
        h(
          'div',
          { className: 'ses-row', style: { paddingBottom: 12 } },
          h(
            'label',
            { className: 'ses-btn' },
            t('readerAttach'),
            h('input', {
              type: 'file',
              accept: 'image/png,image/jpeg,image/webp,image/gif',
              className: 'ses-sr',
              onChange: onPickImage,
              'aria-label': t('readerAttach'),
            }),
          ),
          h('span', { className: 'ses-hint' }, attachment?.name ?? t('readerNoImage')),
          actionButton('reader', 'reader', 'ses-btn--primary'),
          actionButton('role', 'role'),
        ),
        h(
          'section',
          {
            className: 'ses-card',
            'aria-labelledby': 'ses-profile-title',
            style: { marginTop: 12, marginBottom: 12 },
          },
          h(
            'div',
            { className: 'ses-cardHead' },
            h('h3', { id: 'ses-profile-title', className: 'ses-cardTitle' }, t('hostSettings')),
            h(
              'div',
              { className: 'ses-row' },
              actionButton('settings', 'loadSettings'),
              actionButton('save_settings', 'saveSettings', 'ses-btn--primary'),
            ),
          ),
          h(
            'p',
            { className: 'ses-hint' },
            [
              `${t('persistence')}: ${persistenceText}`,
              profile.writable ? '' : t('settingsReadOnly'),
              saveNote !== '' ? t('settingsSaved') : '',
            ]
              .filter((part) => part !== '')
              .join(' · '),
          ),
          h('p', { className: 'ses-warn', role: 'note' }, t('backendExecutionWarning')),
          profile.note !== '' ? h('p', { className: 'ses-hint' }, profile.note) : null,
          h(
            'div',
            { className: 'ses-settingsGrid' },
            profileCheckbox(t('enabledSetting'), 'ses-enabled', 'enabled'),
            profileCheckbox(t('subagentsEnabled'), 'ses-subagents-enabled', 'subagentsEnabled'),
            profileCheckbox(
              t('allowBackendExecution'),
              'ses-allow-backend-execution',
              'allowBackendExecution',
            ),
            profileSelect(t('activation'), 'ses-activation', 'activation', ACTIVATION_VALUES),
            profileSelect(t('presetLabel'), 'ses-profile-preset', 'preset', PRESET_NAMES),
            profileSelect(t('backend'), 'ses-profile-backend', 'backend', BACKEND_VALUES),
            profileSelect(
              t('powerContext'),
              'ses-profile-context',
              'diagramContext',
              POWER_CONTEXTS,
            ),
            profileField(t('maxImages'), 'ses-max-images', 'maxImages'),
            profileSelect(t('readerMode'), 'ses-reader-mode', 'readerMode', READER_MODE_VALUES),
            profileField(
              t('readerCatalogProvider'),
              'ses-reader-cat-provider',
              'readerCatalogProvider',
            ),
            profileField(t('readerCatalogModel'), 'ses-reader-cat-model', 'readerCatalogModel'),
            profileField(
              t('readerCustomProvider'),
              'ses-reader-custom-provider',
              'readerCustomProvider',
            ),
            profileField(t('readerCustomModel'), 'ses-reader-custom-model', 'readerCustomModel'),
            profileSelect(
              t('readerThinking'),
              'ses-reader-thinking',
              'readerThinking',
              READER_THINKING_VALUES,
            ),
            profileField(t('effort'), 'ses-reader-effort', 'readerEffort'),
            profileField(t('readerPreset'), 'ses-reader-preset', 'readerPreset'),
          ),
        ),
      ),
    );
  }

  function field(label, id, value, onChange, placeholder) {
    return h(
      'label',
      { className: 'ses-field', htmlFor: id },
      h('span', null, label),
      h('input', {
        id,
        className: 'ses-input',
        value,
        placeholder,
        onChange: (event) => onChange(event.target.value),
      }),
    );
  }

  function selectField(label, id, options, value, onChange, labelOf, withEmpty) {
    const labelText = typeof labelOf === 'function' ? labelOf : (candidate) => candidate;
    return h(
      'label',
      { className: 'ses-field', htmlFor: id },
      h('span', null, label),
      h(
        'select',
        {
          id,
          className: 'ses-select',
          value,
          onChange: (event) => onChange(event.target.value),
        },
        withEmpty === true ? h('option', { value: '' }, labelText('')) : null,
        options.map((option) => h('option', { key: option, value: option }, labelText(option))),
      ),
    );
  }

  return { Workbench, WorkbenchIcon };
}

function catalogModelsOf(data) {
  if (data === null || typeof data !== 'object') return [];
  if (!Array.isArray(data.models)) return [];
  return data.models
    .filter((model) => model !== null && typeof model === 'object')
    .map((model) => ({
      key: `${String(model.provider ?? '')}\u0000${String(model.model ?? '')}`,
      label: `${String(model.name ?? model.model ?? '')} (${String(model.provider ?? '')})`,
      efforts: Array.isArray(model.reasoning_efforts)
        ? model.reasoning_efforts.filter((effort) => typeof effort === 'string')
        : [],
    }));
}

function resultCatalogModels(result) {
  if (result === null || result.ok !== true || result.action !== 'catalog') return [];
  return catalogModelsOf(result.data);
}

function catalogEffortOptions(models, modelKey) {
  const model = models.find((candidate) => candidate.key === modelKey);
  return model?.efforts ?? [];
}
