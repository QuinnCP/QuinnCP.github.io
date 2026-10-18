export type Vec2 = {
  x: number;
  y: number;
};

export type DesignModel = {
  schemaVersion: number;
  widthMm: number;
  heightMm: number;
  curve: {
    control1: Vec2;
    control2: Vec2;
  };
};

export const SCHEMA_VERSION = 1;

export const DESIGN_LIMITS = {
  widthMin: 10,
  widthMax: 180,
  heightMin: 10,
  heightMax: 180,
  controlXMin: -0.9,
  controlXMax: 1.2,
  controlYMin: -1.1,
  controlYMax: 2.1,
};

export const DEFAULT_DESIGN: DesignModel = {
  schemaVersion: SCHEMA_VERSION,
  widthMm: 75,
  heightMm: 150,
  curve: {
    control1: { x: 0.18, y: -0.18 },
    control2: { x: 0.14, y: 1.18 },
  },
};

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function toWorldControl(control: Vec2, widthMm: number, heightMm: number): Vec2 {
  return {
    x: widthMm + control.x * widthMm,
    y: control.y * heightMm,
  };
}

export function fromWorldControl(point: Vec2, widthMm: number, heightMm: number): Vec2 {
  return {
    x: (point.x - widthMm) / widthMm,
    y: point.y / heightMm,
  };
}

export function normalizeControl(control: Vec2): Vec2 {
  return {
    x: clamp(control.x, DESIGN_LIMITS.controlXMin, DESIGN_LIMITS.controlXMax),
    y: clamp(control.y, DESIGN_LIMITS.controlYMin, DESIGN_LIMITS.controlYMax),
  };
}

export function normalizeDesign(input: Partial<DesignModel> | null | undefined): DesignModel {
  const base = DEFAULT_DESIGN;
  const width = clamp(
    isFiniteNumber(input?.widthMm) ? input.widthMm : base.widthMm,
    DESIGN_LIMITS.widthMin,
    DESIGN_LIMITS.widthMax,
  );
  const height = clamp(
    isFiniteNumber(input?.heightMm) ? input.heightMm : base.heightMm,
    DESIGN_LIMITS.heightMin,
    DESIGN_LIMITS.heightMax,
  );

  const control1 = normalizeControl(input?.curve?.control1 ?? base.curve.control1);
  const control2 = normalizeControl(input?.curve?.control2 ?? base.curve.control2);

  return {
    schemaVersion: SCHEMA_VERSION,
    widthMm: width,
    heightMm: height,
    curve: { control1, control2 },
  };
}

export function sanitizeDesignForStorage(input: unknown): DesignModel | null {
  if (!input || typeof input !== 'object') {
    return null;
  }

  const next = normalizeDesign(input as Partial<DesignModel>);
  return validateDesign(next).length === 0 ? next : null;
}

export function validateDesign(design: DesignModel): string[] {
  const errors: string[] = [];

  if (!isFiniteNumber(design.widthMm) || design.widthMm <= 0) {
    errors.push('Width must be a positive number.');
  }
  if (!isFiniteNumber(design.heightMm) || design.heightMm <= 0) {
    errors.push('Height must be a positive number.');
  }

  if (design.widthMm < DESIGN_LIMITS.widthMin || design.widthMm > DESIGN_LIMITS.widthMax) {
    errors.push(`Width must stay between ${DESIGN_LIMITS.widthMin} and ${DESIGN_LIMITS.widthMax} mm.`);
  }
  if (design.heightMm < DESIGN_LIMITS.heightMin || design.heightMm > DESIGN_LIMITS.heightMax) {
    errors.push(`Height must stay between ${DESIGN_LIMITS.heightMin} and ${DESIGN_LIMITS.heightMax} mm.`);
  }

  if (!isFiniteNumber(design.curve.control1.x) || !isFiniteNumber(design.curve.control1.y)) {
    errors.push('Control point 1 must use finite coordinates.');
  }
  if (!isFiniteNumber(design.curve.control2.x) || !isFiniteNumber(design.curve.control2.y)) {
    errors.push('Control point 2 must use finite coordinates.');
  }

  const control1 = design.curve.control1;
  const control2 = design.curve.control2;

  if (control1.x < DESIGN_LIMITS.controlXMin || control1.x > DESIGN_LIMITS.controlXMax) {
    errors.push(`Control 1 X must stay between ${DESIGN_LIMITS.controlXMin} and ${DESIGN_LIMITS.controlXMax}.`);
  }
  if (control1.y < DESIGN_LIMITS.controlYMin || control1.y > DESIGN_LIMITS.controlYMax) {
    errors.push(`Control 1 Y must stay between ${DESIGN_LIMITS.controlYMin} and ${DESIGN_LIMITS.controlYMax}.`);
  }
  if (control2.x < DESIGN_LIMITS.controlXMin || control2.x > DESIGN_LIMITS.controlXMax) {
    errors.push(`Control 2 X must stay between ${DESIGN_LIMITS.controlXMin} and ${DESIGN_LIMITS.controlXMax}.`);
  }
  if (control2.y < DESIGN_LIMITS.controlYMin || control2.y > DESIGN_LIMITS.controlYMax) {
    errors.push(`Control 2 Y must stay between ${DESIGN_LIMITS.controlYMin} and ${DESIGN_LIMITS.controlYMax}.`);
  }

  const distanceBetweenHandles = Math.hypot(control1.x - control2.x, control1.y - control2.y);
  if (distanceBetweenHandles < 0.08) {
    errors.push('Control handles must be distinct to form a valid curve.');
  }

  if (Math.abs(control1.x) + Math.abs(control2.x) < 0.12) {
    errors.push('The curve is too close to a flat line and should be reshaped.');
  }

  const cp1 = toWorldControl(control1, design.widthMm, design.heightMm);
  const cp2 = toWorldControl(control2, design.widthMm, design.heightMm);

  const startRightEdgeDistance = Math.hypot(cp1.x - design.widthMm, cp1.y - 0);
  const endRightEdgeDistance = Math.hypot(cp2.x - design.widthMm, cp2.y - design.heightMm);
  if (startRightEdgeDistance < 4 && endRightEdgeDistance < 4) {
    errors.push('The curve is degenerate and would collapse the rib profile.');
  }

  return errors;
}

export function buildOutlinePath(design: DesignModel): string {
  const start = { x: 0, y: 0 };
  const end = { x: design.widthMm, y: design.heightMm };
  const cp1 = toWorldControl(design.curve.control1, design.widthMm, design.heightMm);
  const cp2 = toWorldControl(design.curve.control2, design.widthMm, design.heightMm);

  return `M ${start.x} ${start.y} L ${end.x} ${start.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${end.x} ${end.y} L 0 ${end.y} L 0 0 Z`;
}

export function serializeDesignForOrder(design: DesignModel): Record<string, unknown> {
  return {
    schemaVersion: SCHEMA_VERSION,
    widthMm: design.widthMm,
    heightMm: design.heightMm,
    curve: {
      control1: { ...design.curve.control1 },
      control2: { ...design.curve.control2 },
    },
    geometry: {
      outlinePath: buildOutlinePath(design),
      controlPointsWorldMm: {
        control1: toWorldControl(design.curve.control1, design.widthMm, design.heightMm),
        control2: toWorldControl(design.curve.control2, design.widthMm, design.heightMm),
      },
    },
  };
}
