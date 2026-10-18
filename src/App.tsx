import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_DESIGN,
  DESIGN_LIMITS,
  SCHEMA_VERSION,
  buildOutlinePath,
  fromWorldControl,
  normalizeDesign,
  sanitizeDesignForStorage,
  toWorldControl,
  validateDesign,
  type DesignModel,
} from './lib/geometry';

type DimensionKey = 'widthMm' | 'heightMm';
type DragHandle = 'control1' | 'control2';
type CheckoutStatus = 'idle' | 'loading' | 'error' | 'cancelled';

const STORAGE_KEY = 'pottery-rib-design-v1';
const VIEW_BOX = { width: 820, height: 560 };
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? 'https://custompotteryrib.vercel.app'
).replace(/\/+$/, '');

function readStoredDesign(): DesignModel {
  try {
    if (typeof window === 'undefined') {
      return DEFAULT_DESIGN;
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_DESIGN;
    }

    const parsed = JSON.parse(raw) as Partial<DesignModel>;
    const normalized = normalizeDesign(parsed);
    return validateDesign(normalized).length === 0 ? normalized : DEFAULT_DESIGN;
  } catch {
    return DEFAULT_DESIGN;
  }
}

function getCanvasMetrics(design: DesignModel) {
  const padding = 70;
  const points = [
    { x: 0, y: 0 },
    { x: design.widthMm, y: 0 },
    { x: design.widthMm, y: design.heightMm },
    { x: 0, y: design.heightMm },
    toWorldControl(design.curve.control1, design.widthMm, design.heightMm),
    toWorldControl(design.curve.control2, design.widthMm, design.heightMm),
  ];

  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));

  const spanX = Math.max(maxX - minX, 10);
  const spanY = Math.max(maxY - minY, 10);
  const scale = Math.min(
    (VIEW_BOX.width - padding * 2) / spanX,
    (VIEW_BOX.height - padding * 2) / spanY,
  );

  return {
    scale,
    offsetX: (VIEW_BOX.width - (maxX + minX) * scale) / 2,
    offsetY: (VIEW_BOX.height - (maxY + minY) * scale) / 2,
  };
}

function App() {
  const [design, setDesign] = useState<DesignModel>(() => readStoredDesign());
  const [validationMessage, setValidationMessage] = useState<string>('Valid design saved locally.');
  const [checkoutStatus, setCheckoutStatus] = useState<CheckoutStatus>('idle');
  const [draftValues, setDraftValues] = useState({
    widthMm: DEFAULT_DESIGN.widthMm.toString(),
    heightMm: DEFAULT_DESIGN.heightMm.toString(),
  });
  const [dragHandle, setDragHandle] = useState<DragHandle | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') === 'cancelled') {
      setCheckoutStatus('cancelled');
      setValidationMessage('Checkout canceled. Your design is still saved locally.');
    }
  }, []);

  useEffect(() => {
    setDraftValues({
      widthMm: String(design.widthMm),
      heightMm: String(design.heightMm),
    });
  }, [design]);

  useEffect(() => {
    const errors = validateDesign(design);
    if (errors.length === 0) {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ ...design, schemaVersion: SCHEMA_VERSION }),
        );
      } catch {
        // Ignore storage failures and keep the last valid design in memory.
      }

      if (checkoutStatus !== 'cancelled') {
        setValidationMessage('Valid design saved locally.');
      }
      return;
    }

    if (checkoutStatus !== 'cancelled') {
      setValidationMessage(errors[0]);
    }
  }, [design, checkoutStatus]);

  const canvasMetrics = useMemo(() => getCanvasMetrics(design), [design]);
  const outlinePath = useMemo(() => buildOutlinePath(design), [design]);
  const handleStatusText = dragHandle ? `Active: Control ${dragHandle === 'control1' ? '1' : '2'}` : 'Ready to adjust';

  const control1World = useMemo(
    () => toWorldControl(design.curve.control1, design.widthMm, design.heightMm),
    [design],
  );

  const control2World = useMemo(
    () => toWorldControl(design.curve.control2, design.widthMm, design.heightMm),
    [design],
  );

  const persistDesign = (nextDesign: DesignModel) => {
    const saved = { ...nextDesign, schemaVersion: SCHEMA_VERSION };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Best effort: the in-memory design remains valid even if storage is unavailable.
    }
  };

  const updateDraftValue = (key: DimensionKey, value: string) => {
    setDraftValues((current) => ({ ...current, [key]: value }));

    if (value.trim() === '') {
      return;
    }

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setValidationMessage('Please enter a valid number.');
      return;
    }

    const min = key === 'widthMm' ? DESIGN_LIMITS.widthMin : DESIGN_LIMITS.heightMin;
    const max = key === 'widthMm' ? DESIGN_LIMITS.widthMax : DESIGN_LIMITS.heightMax;

    if (parsed < min || parsed > max) {
      setValidationMessage(`${key === 'widthMm' ? 'Width' : 'Height'} must stay between ${min} and ${max} mm.`);
      return;
    }

    const nextDesign = normalizeDesign({ ...design, [key]: parsed });
    const nextErrors = validateDesign(nextDesign);
    if (nextErrors.length > 0) {
      setValidationMessage(nextErrors[0]);
      return;
    }

    setDesign(nextDesign);
    persistDesign(nextDesign);
  };

  const commitDraftValue = (key: DimensionKey) => {
    const raw = draftValues[key];
    const previousValue = design[key];
    const parsed = Number(raw);

    if (raw.trim() === '' || !Number.isFinite(parsed)) {
      setDraftValues((current) => ({ ...current, [key]: String(previousValue) }));
      setValidationMessage('Please enter a valid number.');
      return;
    }

    const min = key === 'widthMm' ? DESIGN_LIMITS.widthMin : DESIGN_LIMITS.heightMin;
    const max = key === 'widthMm' ? DESIGN_LIMITS.widthMax : DESIGN_LIMITS.heightMax;

    if (parsed < min || parsed > max) {
      setDraftValues((current) => ({ ...current, [key]: String(previousValue) }));
      setValidationMessage(`${key === 'widthMm' ? 'Width' : 'Height'} must stay between ${min} and ${max} mm.`);
      return;
    }

    const nextDesign = normalizeDesign({ ...design, [key]: parsed });
    const errors = validateDesign(nextDesign);
    if (errors.length > 0) {
      setDraftValues((current) => ({ ...current, [key]: String(previousValue) }));
      setValidationMessage(errors[0]);
      return;
    }

    setDesign(nextDesign);
    persistDesign(nextDesign);
  };

  const handleReset = () => {
    const resetDesign = normalizeDesign(DEFAULT_DESIGN);
    setDesign(resetDesign);
    setCheckoutStatus('idle');
    setDragHandle(null);
    setValidationMessage('Valid design saved locally.');
    persistDesign(resetDesign);

    const url = new URL(window.location.href);
    url.searchParams.delete('checkout');
    window.history.replaceState({}, '', url);
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!dragHandle || !svgRef.current) {
      return;
    }

    const rect = svgRef.current.getBoundingClientRect();
    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;
    const pointInSvg = {
      x: xRatio * VIEW_BOX.width,
      y: yRatio * VIEW_BOX.height,
    };

    const actualPoint = {
      x: (pointInSvg.x - canvasMetrics.offsetX) / canvasMetrics.scale,
      y: (pointInSvg.y - canvasMetrics.offsetY) / canvasMetrics.scale,
    };

    const normalizedPoint = fromWorldControl(actualPoint, design.widthMm, design.heightMm);
    const nextDesign = normalizeDesign({
      ...design,
      curve: {
        ...design.curve,
        [dragHandle]: normalizedPoint,
      },
    });

    const errors = validateDesign(nextDesign);
    if (errors.length > 0) {
      setValidationMessage(errors[0]);
      return;
    }

    setDesign(nextDesign);
    persistDesign(nextDesign);
    setValidationMessage('Valid design saved locally.');
  };

  const handlePointerUp = () => {
    setDragHandle(null);
  };

  const handlePointerDown = (handle: DragHandle) => (event: React.PointerEvent<SVGCircleElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragHandle(handle);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePurchase = async () => {
    const currentDesign = normalizeDesign(design);
    const designErrors = validateDesign(currentDesign);
    if (designErrors.length > 0) {
      setValidationMessage(designErrors[0]);
      return;
    }

    if (!API_BASE_URL) {
      setCheckoutStatus('error');
      setValidationMessage('Set VITE_API_BASE_URL to your deployed Vercel backend before checkout.');
      return;
    }

    setCheckoutStatus('loading');
    setValidationMessage('Creating secure checkout session...');

    try {
      const response = await fetch(`${API_BASE_URL}/api/create-checkout-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          design: {
            schemaVersion: SCHEMA_VERSION,
            widthMm: currentDesign.widthMm,
            heightMm: currentDesign.heightMm,
            curve: {
              control1: { ...currentDesign.curve.control1 },
              control2: { ...currentDesign.curve.control2 },
            },
          },
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        error?: string | { message?: string };
        checkoutUrl?: string;
      };

      if (!response.ok || !body.checkoutUrl) {
        setCheckoutStatus('error');
        const errorMessage = typeof body.error === 'string' ? body.error : body.error?.message;
        setValidationMessage(errorMessage ?? 'Unable to create the checkout session right now.');
        return;
      }

      window.location.assign(body.checkoutUrl);
    } catch (error) {
      setCheckoutStatus('error');
      const message = error instanceof Error ? error.message : 'Checkout could not be started.';
      setValidationMessage(`Checkout failed: ${message}`);
    }
  };

  return (
    <div className="page-shell">
      <header className="top-bar">
        <div className="brand-block">
          <p className="brand-kicker">Custom pottery tool</p>
          <h1>Pottery Rib Designer</h1>
        </div>

        <div className="banner-actions">
          <button type="button" className="button secondary" onClick={handleReset}>
            Reset
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="editor-card" aria-label="Pottery rib design canvas">
          <div className="canvas-topline">
            <span className="inline-pill">Profile preview</span>
            <span className="canvas-meta">
              {design.widthMm} × {design.heightMm} mm
            </span>
          </div>

          <svg
            ref={svgRef}
            className="design-canvas"
            viewBox={`0 0 ${VIEW_BOX.width} ${VIEW_BOX.height}`}
            role="img"
            aria-label="Pottery rib profile preview"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            <rect
              x={0}
              y={0}
              width={VIEW_BOX.width}
              height={VIEW_BOX.height}
              className="canvas-background"
            />

            <g transform={`translate(${canvasMetrics.offsetX} ${canvasMetrics.offsetY}) scale(${canvasMetrics.scale})`}>
              <path d={outlinePath} className="rib-shape" />
              <line x1={design.widthMm} y1={0} x2={control1World.x} y2={control1World.y} className="guide-line" />
              <line x1={design.widthMm} y1={design.heightMm} x2={control2World.x} y2={control2World.y} className="guide-line" />
              <circle
                cx={control1World.x}
                cy={control1World.y}
                r={2.7}
                className={dragHandle === 'control1' ? 'drag-handle active' : 'drag-handle'}
                onPointerDown={handlePointerDown('control1')}
              />
              <circle
                cx={control2World.x}
                cy={control2World.y}
                r={2.7}
                className={dragHandle === 'control2' ? 'drag-handle active' : 'drag-handle'}
                onPointerDown={handlePointerDown('control2')}
              />
              <circle cx={design.widthMm} cy={0} r={2.4} className="endpoint" />
              <circle cx={design.widthMm} cy={design.heightMm} r={2.4} className="endpoint" />
            </g>
          </svg>
        </section>

        <aside className="control-panel" aria-label="Pottery rib controls">
          <div className="panel-header">
            <h2>Dimensions</h2>
          </div>

          <div className="controls-stack">
            <label className="input-row">
              <span>Width</span>
              <div className="input-shell">
                <input
                  aria-label="Width in millimeters"
                  type="number"
                  min={DESIGN_LIMITS.widthMin}
                  max={DESIGN_LIMITS.widthMax}
                  step="1"
                  value={draftValues.widthMm}
                  onChange={(event) => updateDraftValue('widthMm', event.target.value)}
                  onBlur={() => commitDraftValue('widthMm')}
                />
                <span className="unit">mm</span>
              </div>
            </label>

            <label className="input-row">
              <span>Height</span>
              <div className="input-shell">
                <input
                  aria-label="Height in millimeters"
                  type="number"
                  min={DESIGN_LIMITS.heightMin}
                  max={DESIGN_LIMITS.heightMax}
                  step="1"
                  value={draftValues.heightMm}
                  onChange={(event) => updateDraftValue('heightMm', event.target.value)}
                  onBlur={() => commitDraftValue('heightMm')}
                />
                <span className="unit">mm</span>
              </div>
            </label>
          </div>

          <div className="status-box" role="status" aria-live="polite">
            {validationMessage}
          </div>

          <div className="design-summary" aria-live="polite">
            <div>
              <dt>Curve handles</dt>
              <dd>{handleStatusText}</dd>
            </div>
            <div>
              <dt>Design size</dt>
              <dd>
                {design.widthMm} × {design.heightMm} mm
              </dd>
            </div>
          </div>

          <button
            type="button"
            className="purchase-button"
            onClick={handlePurchase}
            disabled={checkoutStatus === 'loading'}
          >
            {checkoutStatus === 'loading' ? 'Creating Checkout...' : 'Order Custom Rib — $20'}
          </button>
        </aside>
      </main>
    </div>
  );
}

export default App;
