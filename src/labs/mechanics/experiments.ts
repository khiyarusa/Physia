import { MATERIAL_PRESETS, MECHANICS_CONFIG } from '../../config/mechanics';
import {
  createConstraint,
  createRigidBodyEntity,
  type ConstraintIR,
  type SceneDocument,
  type Vec3,
} from '../../sim/ir';
import {
  collide1D,
  frictionStoppingDistance,
  inclinationSlipAngleRad,
  pendulumPeriod,
  projectileAnalytic,
  radToDeg,
  springPeriod,
} from '../../sim/mechanics/formulas';
import {
  baseMechanicsDoc,
  createFloorEntity,
  createRampEntity,
  quatZ,
  rotatedPoint,
} from './scenarios';
import type {
  ExperimentCheck,
  ExperimentDef,
  ExperimentParams,
  ExperimentVariable,
  LocalizedText,
} from './types';

const G = 9.81;
const ZERO_GRAVITY: Vec3 = [0, 0, 0];
const V0_PROJECTILE = 10;

function num(params: ExperimentParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(params: ExperimentParams, key: string, fallback: string): string {
  const value = params[key];
  return typeof value === 'string' ? value : fallback;
}

function materialName(value: string): 'ice' | 'wood' | 'steel' | 'rubber' | 'glass' | 'foam' {
  if (
    value === 'ice' ||
    value === 'steel' ||
    value === 'rubber' ||
    value === 'glass' ||
    value === 'foam'
  ) {
    return value;
  }
  return 'wood';
}

function numVariable(
  key: string,
  fa: string,
  en: string,
  unit: string,
  min: number,
  max: number,
  step: number,
  defaultValue: number,
): ExperimentVariable {
  return {
    key,
    kind: 'number',
    label: { fa, en },
    unit,
    min,
    max,
    step,
    defaultValue,
  };
}

function materialVariable(defaultValue = 'wood'): ExperimentVariable {
  return {
    key: 'material',
    kind: 'select',
    label: { fa: 'جنس سطح', en: 'Surface material' },
    options: [
      { value: 'ice', label: { fa: 'یخ', en: 'Ice' } },
      { value: 'wood', label: { fa: 'چوب', en: 'Wood' } },
      { value: 'rubber', label: { fa: 'لاستیک', en: 'Rubber' } },
    ],
    defaultValue,
  };
}

function localize(fa: string, en: string): LocalizedText {
  return { fa, en };
}

// ── 1. Projectile range ────────────────────────────────────────────────────
function buildProjectileScene(params: ExperimentParams): SceneDocument {
  const angleDeg = num(params, 'angleDeg', 45);
  const angleRad = (angleDeg * Math.PI) / 180;
  const radius = 0.2;
  const ground = createFloorEntity({
    size: [30, 0.5, 10],
    position: [10, -0.25, 0],
    friction: 0.1,
    restitution: 0,
  });
  const ball = createRigidBodyEntity({
    id: 'ball',
    name: 'Projectile',
    shape: 'sphere',
    size: [radius * 2, radius * 2, radius * 2],
    position: [0, radius, 0],
    velocity: [V0_PROJECTILE * Math.cos(angleRad), V0_PROJECTILE * Math.sin(angleRad), 0],
    material: { density: 1000, friction: 0.1, restitution: 0 },
    color: '#F97316',
    visualMaterialId: 'glossy',
    mass: 1,
    ccd: true,
  });
  return baseMechanicsDoc({
    name: 'Experiment: Projectile range',
    seed: 101,
    entities: [ground, ball],
    camera: { target: [5, 2.5, 0], distance: 14, azimuth: 0.5, polar: 1.12 },
  });
}

const projectileExperiment: ExperimentDef = {
  id: 'projectile-range',
  order: 1,
  title: localize('برد پرتابه', 'Projectile range'),
  goal: localize(
    'زاویهٔ پرتاب را عوض کن و ببین برد توپ چطور با فرمول می‌خواند.',
    'Change the launch angle and watch how the ball’s range compares with the formula.',
  ),
  why: localize(
    'حرکت افقی و عمودی مستقل‌اند؛ فقط گرانش عمودی کار می‌کند و برد از R = v²·sin(2θ)/g به دست می‌آید. زاویه‌های مکمل (30° و 60°) برد یکسان می‌دهند.',
    'Horizontal and vertical motion are independent; only gravity acts vertically, giving R = v²·sin(2θ)/g. Complementary angles (30° and 60°) give the same range.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم توپ 45 درجه همیشه دورترین است؛ در خأل درست است، ولی با مقاومت هوا زاویهٔ بهینه کمتر می‌شود.',
    'We assume 45° always goes farthest; that is true in vacuum, but air drag lowers the best angle.',
  ),
  hint: localize(
    'برای شروع دکمهٔ پخش را بزن و تا فرود توپ صبر کن.',
    'Press play and wait until the ball lands to get the first range reading.',
  ),
  steps: [
    {
      text: localize(
        'دکمهٔ پخش را بزن و پرواز توپ را تماشا کن.',
        'Press play and watch the ball fly.',
      ),
      highlightEntityId: 'ball',
    },
    {
      text: localize(
        'زاویه را 45 درجه بگذار و صبر کن تا توپ بنشیند.',
        'Set the angle to 45° and wait for the ball to land.',
      ),
      highlightEntityId: 'ball',
    },
    {
      text: localize(
        'حالا مقدار اندازه‌گیری‌شده را با فرمول مقایسه کن.',
        'Compare the measured range with the formula.',
      ),
      passCheckId: 'range',
    },
  ],
  variables: [numVariable('angleDeg', 'زاویهٔ پرتاب', 'Launch angle', '°', 20, 70, 1, 45)],
  checks: [
    {
      id: 'range',
      quantity: 'range',
      label: localize('برد افقی', 'Horizontal range'),
      unit: 'm',
      formula: localize('R = v² · sin(2θ) / g', 'R = v² · sin(2θ) / g'),
      analytic: (params) =>
        projectileAnalytic(V0_PROJECTILE, num(params, 'angleDeg', 45), G).rangeM,
      measuredKey: 'range',
      tolerancePct: MECHANICS_CONFIG.tests.projectileTolerancePct,
    },
  ],
  buildScene: buildProjectileScene,
  cameraKey: 'projectile',
};

// ── 2. Free fall + bounce ──────────────────────────────────────────────────
function buildBounceScene(params: ExperimentParams): SceneDocument {
  const material = materialName(str(params, 'material', 'rubber'));
  const preset = MATERIAL_PRESETS[material];
  const dropHeight = num(params, 'dropHeight', 2);
  const radius = 0.2;
  const ground = createFloorEntity({
    size: [10, 0.5, 6],
    position: [0, -0.25, 0],
    friction: preset.friction,
    restitution: preset.restitution,
  });
  const ball = createRigidBodyEntity({
    id: 'ball',
    name: 'Bounce ball',
    shape: 'sphere',
    size: [radius * 2, radius * 2, radius * 2],
    position: [0, dropHeight + radius, 0],
    material: {
      density: preset.density,
      friction: preset.friction,
      restitution: preset.restitution,
    },
    color: preset.color,
    visualMaterialId: preset.visual,
    mass: 1,
  });
  return baseMechanicsDoc({
    name: 'Experiment: Bounce restitution',
    seed: 102,
    entities: [ground, ball],
    camera: { target: [0, 1.4, 0], distance: 8, azimuth: 0.45, polar: 1.15 },
  });
}

const bounceExperiment: ExperimentDef = {
  id: 'bounce-restitution',
  order: 2,
  title: localize('سقوط و جهش', 'Free fall and bounce'),
  goal: localize(
    'ضریب بازگشت لاستیک را از نسبت ارتفاع جهش اندازه بگیر.',
    'Measure the rubber ball’s restitution from the ratio of bounce heights.',
  ),
  why: localize(
    'در برخورد، بخشی از انرژی به گرما می‌رود. برای جهش روی سطح صفر، e = √(h₂/h₁). مقدارهای جدول «معمول» هستند و سطح واقعی فرق می‌کند.',
    'Some energy turns into heat at impact. For a bounce on the same surface, e = √(h₂/h₁). The table values are typical; real surfaces vary.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم توپ سبک‌تر بالاتر می‌پرد؛ در حالی که بدون مقاومت هوا، جنس و ضریب بازگشت تعیین‌کننده است.',
    'We think a lighter ball bounces higher; without air drag it is the material’s restitution that decides.',
  ),
  hint: localize(
    'پس از برخورد اول صبر کن تا توپ به بالاترین نقطهٔ جهش برسد.',
    'After the first impact, wait for the ball to reach the top of its bounce.',
  ),
  steps: [
    {
      text: localize(
        'توپ را رها کن و اولین برخورد را ببین.',
        'Release the ball and watch the first impact.',
      ),
      highlightEntityId: 'ball',
      minTimeSec: 0.2,
    },
    {
      text: localize('ارتفاع جهش اول را تماشا کن.', 'Watch the height of the first bounce.'),
      highlightEntityId: 'ball',
      minTimeSec: 1.2,
    },
    {
      text: localize(
        'ضریب بازگشت اندازه‌گیری‌شده را با جنس مقایسه کن.',
        'Compare measured restitution with the material preset.',
      ),
      passCheckId: 'restitution',
    },
  ],
  variables: [
    materialVariable('rubber'),
    numVariable('dropHeight', 'ارتفاع رهاسازی', 'Drop height', 'm', 1, 4, 0.1, 2),
  ],
  checks: [
    {
      id: 'restitution',
      quantity: 'restitution',
      label: localize('ضریب بازگشت', 'Restitution'),
      unit: '',
      formula: localize('e = √(h₂ / h₁)', 'e = √(h₂ / h₁)'),
      analytic: (params) =>
        MATERIAL_PRESETS[materialName(str(params, 'material', 'rubber'))].restitution,
      measuredKey: 'restitution',
      toleranceAbs: MECHANICS_CONFIG.tests.restitutionTolerance,
    },
  ],
  buildScene: buildBounceScene,
  cameraKey: 'bounce',
};

// ── 3. Inclined plane ──────────────────────────────────────────────────────
function buildInclineScene(params: ExperimentParams): SceneDocument {
  const angleDeg = num(params, 'angleDeg', 40);
  const angleRad = (angleDeg * Math.PI) / 180;
  const material = materialName(str(params, 'material', 'wood'));
  const preset = MATERIAL_PRESETS[material];
  const length = 6;
  const thickness = 0.2;
  const rampPos: Vec3 = [
    0,
    (length / 2) * Math.sin(angleRad) + (thickness / 2) * Math.cos(angleRad),
    0,
  ];
  const q = quatZ(-angleRad);
  const ramp = createRampEntity('ramp', {
    position: rampPos,
    angleDeg,
    size: [length, thickness, 2],
    friction: preset.friction,
    restitution: preset.restitution,
  });
  const blockSize: Vec3 = [0.7, 0.3, 0.7];
  const local: Vec3 = [-length / 2 + 1.0, thickness / 2 + blockSize[1] / 2 + 0.01, 0];
  const block = createRigidBodyEntity({
    id: 'block',
    name: 'Block',
    shape: 'box',
    size: blockSize,
    position: rotatedPoint(rampPos, local, q),
    orientation: q,
    material: {
      density: preset.density,
      friction: preset.friction,
      restitution: preset.restitution,
    },
    color: preset.color,
    visualMaterialId: preset.visual,
    mass: 1,
  });
  const floor = createFloorEntity({ size: [16, 0.5, 6], position: [1, -0.25, 0] });
  return baseMechanicsDoc({
    name: 'Experiment: Inclined plane',
    seed: 103,
    entities: [floor, ramp, block],
    camera: { target: [0, 1.3, 0], distance: 9, azimuth: 0.2, polar: 1.1 },
  });
}

const inclineExperiment: ExperimentDef = {
  id: 'incline-slip',
  order: 3,
  title: localize('صفحهٔ شیب‌دار', 'Inclined plane'),
  goal: localize(
    'زاویهٔ لغزش را برای چوب، لاستیک و یخ پیدا کن و با tanθ = μ مقایسه کن.',
    'Find the slip angle for wood, rubber, and ice and compare it with tanθ = μ.',
  ),
  why: localize(
    'تا وقتی tanθ از ضریب اصطکاک بیشتر نشود بلوک می‌ماند؛ در لغزش، شتاب a = g(sinθ − μcosθ) است. پس از اندازه‌گیری شتاب می‌توان μ و زاویهٔ لغزش را بازیابی کرد.',
    'The block stays until tanθ exceeds friction; while sliding, a = g(sinθ − μcosθ). Measuring acceleration lets us recover μ and the slip angle.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم جرم بلوک روی شتاب لغزش اثر دارد؛ شتاب مستقل از جرم است.',
    'We think block mass changes the slide acceleration; the acceleration is independent of mass.',
  ),
  hint: localize(
    'برای لاستیک زاویه را بالاتر از 45 درجه ببر تا بلوک شروع به لغزیدن کند.',
    'For rubber, raise the angle above 45° so the block starts to slide.',
  ),
  steps: [
    {
      text: localize(
        'بلوک را روی شیب ببین و پخش را بزن.',
        'Look at the block on the slope and press play.',
      ),
      highlightEntityId: 'block',
    },
    {
      text: localize(
        'زاویه را تغییر بده تا بلوک بلغزد.',
        'Change the angle until the block slides.',
      ),
      highlightEntityId: 'ramp',
      minTimeSec: 0.3,
    },
    {
      text: localize(
        'زاویهٔ لغزش بازیابی‌شده را با tan⁻¹(μ) مقایسه کن.',
        'Compare the recovered slip angle with tan⁻¹(μ).',
      ),
      passCheckId: 'slipAngle',
    },
  ],
  variables: [
    materialVariable('wood'),
    numVariable('angleDeg', 'زاویهٔ شیب', 'Ramp angle', '°', 10, 65, 1, 40),
  ],
  checks: [
    {
      id: 'slipAngle',
      quantity: 'slipAngleDeg',
      label: localize('زاویهٔ لغزش', 'Slip angle'),
      unit: '°',
      formula: localize('θ = tan⁻¹(μ)', 'θ = tan⁻¹(μ)'),
      analytic: (params) =>
        radToDeg(
          inclinationSlipAngleRad(
            MATERIAL_PRESETS[materialName(str(params, 'material', 'wood'))].friction,
          ),
        ),
      measuredKey: 'slipAngleDeg',
      toleranceAbs: MECHANICS_CONFIG.tests.inclineToleranceDeg,
    },
  ],
  buildScene: buildInclineScene,
  cameraKey: 'incline',
};

// ── 4. Elastic collision ───────────────────────────────────────────────────
function collisionScene(name: string, seed: number, restitution: number): SceneDocument {
  const material = { density: 1000, friction: 0, restitution };
  const radius = 0.25;
  const a = createRigidBodyEntity({
    id: 'ball-a',
    name: 'Ball A',
    shape: 'sphere',
    size: [radius * 2, radius * 2, radius * 2],
    position: [-2, 1, 0],
    velocity: [3, 0, 0],
    material,
    color: '#F97316',
    visualMaterialId: 'glossy',
    mass: 1,
  });
  const b = createRigidBodyEntity({
    id: 'ball-b',
    name: 'Ball B',
    shape: 'sphere',
    size: [radius * 2, radius * 2, radius * 2],
    position: [2, 1, 0],
    velocity: [0, 0, 0],
    material,
    color: '#2563EB',
    visualMaterialId: 'glossy',
    mass: 1,
  });
  return baseMechanicsDoc({
    name,
    seed,
    gravity: ZERO_GRAVITY,
    entities: [a, b],
    camera: { target: [0, 1, 0], distance: 8, azimuth: 0.25, polar: 1.2 },
  });
}

const elasticExperiment: ExperimentDef = {
  id: 'elastic-collision',
  order: 4,
  title: localize('برخورد کشسان', 'Elastic collision'),
  goal: localize(
    'ببین دو توپ هم‌جرم سرعت‌شان را جابه‌جا می‌کنند و تکانه ثابت می‌ماند.',
    'Watch two equal-mass balls swap velocities while total momentum stays constant.',
  ),
  why: localize(
    'در برخورد کشسان (e = 1) انرژی جنبشی و تکانه هر دو پایسته‌اند. برای جرم‌های برابر، v₁′ = v₂ و v₂′ = v₁. این آزمایش بدون گرانش و بدون درگ است.',
    'In an elastic collision (e = 1) both kinetic energy and momentum are conserved. For equal masses, v₁′ = v₂ and v₂′ = v₁. This scene has no gravity or drag.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم توپ متحرک متوقف می‌شود و توپ دیگر با نصف سرعت راه می‌افتد؛ در واقع همهٔ سرعت منتقل می‌شود.',
    'We expect the moving ball to stop and the other to creep; in fact the full velocity transfers.',
  ),
  hint: localize(
    'صبر کن تا توپ‌ها به هم برسند و پس از برخورد چند لحظه صبر کن.',
    'Wait for the balls to meet and a moment after impact.',
  ),
  steps: [
    {
      text: localize(
        'دو توپ را ببین: یکی متحرک، یکی ساکن.',
        'See the two balls: one moving, one at rest.',
      ),
      highlightEntityId: 'ball-a',
    },
    {
      text: localize(
        'پخش را بزن و لحظهٔ برخورد را تماشا کن.',
        'Press play and watch the moment of impact.',
      ),
      highlightEntityId: 'ball-b',
      minTimeSec: 1.1,
    },
    {
      text: localize(
        'سرعت‌ها و تکانه را پس از برخورد بررسی کن.',
        'Check the post-impact velocities and momentum.',
      ),
      passCheckId: 'vBAfter',
    },
  ],
  variables: [],
  checks: [
    {
      id: 'vBAfter',
      quantity: 'vBAfter',
      label: localize('سرعت توپ B پس از برخورد', 'Velocity of ball B after impact'),
      unit: 'm/s',
      formula: localize('v₂′ = v₁ (جرم‌های برابر، e = 1)', 'v₂′ = v₁ (equal masses, e = 1)'),
      analytic: () => collide1D(1, 3, 1, 0, 1).v2,
      measuredKey: 'vBAfter',
      tolerancePct: MECHANICS_CONFIG.tests.elasticTolerancePct,
    },
    {
      id: 'vAAfter',
      quantity: 'vAAfter',
      label: localize('سرعت توپ A پس از برخورد', 'Velocity of ball A after impact'),
      unit: 'm/s',
      formula: localize('v₁′ = v₂ = 0', 'v₁′ = v₂ = 0'),
      analytic: () => collide1D(1, 3, 1, 0, 1).v1,
      measuredKey: 'vAAfter',
      toleranceAbs: 0.09,
      toleranceUnit: 'm/s',
    },
    {
      id: 'momentum',
      quantity: 'momentumAfter',
      label: localize('تکانهٔ کل پس از برخورد', 'Total momentum after impact'),
      unit: 'kg·m/s',
      formula: localize('p = m₁v₁ + m₂v₂', 'p = m₁v₁ + m₂v₂'),
      analytic: () => 3,
      measuredKey: 'momentumAfter',
      tolerancePct: MECHANICS_CONFIG.tests.momentumTolerancePct,
    },
  ],
  buildScene: () => collisionScene('Experiment: Elastic collision', 104, 1),
  cameraKey: 'collision',
};

// ── 5. Inelastic collision ─────────────────────────────────────────────────
const inelasticExperiment: ExperimentDef = {
  id: 'inelastic-collision',
  order: 5,
  title: localize('برخورد ناکشسان', 'Inelastic collision'),
  goal: localize(
    'انرژی جنبشی از دست‌رفته را اندازه بگیر و با فرمول مقایسه کن.',
    'Measure the kinetic energy lost in the collision and compare it with the formula.',
  ),
  why: localize(
    'در برخورد کامل ناکشسان (e = 0) اجسام با سرعت مشترک v = p/(m₁+m₂) ادامه می‌دهند. انرژی جنبشی کم می‌شود و به گرما و تغییر شکل می‌رود؛ تکانه همچنان پایسته است.',
    'In a perfectly inelastic collision (e = 0) both bodies leave with common velocity v = p/(m₁+m₂). Kinetic energy drops into heat and deformation; momentum is still conserved.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم تکانه هم با انرژی از بین می‌رود؛ تکانه پایسته می‌ماند و فقط انرژی جنبشی کم می‌شود.',
    'We think momentum disappears with energy; momentum is conserved, only kinetic energy is lost.',
  ),
  hint: localize(
    'پس از برخورد، سرعت مشترک هر دو توپ را ببین.',
    'After impact, look at the shared velocity of both balls.',
  ),
  steps: [
    {
      text: localize(
        'دو توپ هم‌جرم را ببین و پخش را بزن.',
        'See the equal-mass balls and press play.',
      ),
      highlightEntityId: 'ball-a',
    },
    {
      text: localize('پس از برخورد هر دو با هم حرکت می‌کنند.', 'After impact they move together.'),
      highlightEntityId: 'ball-b',
      minTimeSec: 1.4,
    },
    {
      text: localize(
        'کاهش انرژی جنبشی را با فرمول مقایسه کن.',
        'Compare the kinetic energy loss with the formula.',
      ),
      passCheckId: 'keLoss',
    },
  ],
  variables: [],
  checks: [
    {
      id: 'vAfter',
      quantity: 'vBAfter',
      label: localize('سرعت مشترک پس از برخورد', 'Common velocity after impact'),
      unit: 'm/s',
      formula: localize('v = m₁v₁ / (m₁ + m₂)', 'v = m₁v₁ / (m₁ + m₂)'),
      analytic: () => collide1D(1, 3, 1, 0, 0).v1,
      measuredKey: 'vBAfter',
      tolerancePct: 5,
    },
    {
      id: 'keLoss',
      quantity: 'keLoss',
      label: localize('انرژی جنبشی از دست‌رفته', 'Kinetic energy lost'),
      unit: 'J',
      formula: localize('ΔKE = ½m₁v₁² − ½(m₁+m₂)v²', 'ΔKE = ½m₁v₁² − ½(m₁+m₂)v²'),
      analytic: () => 0.5 * 1 * 9 - 0.5 * 2 * 1.5 * 1.5,
      measuredKey: 'keLoss',
      tolerancePct: 5,
    },
  ],
  buildScene: () => collisionScene('Experiment: Inelastic collision', 105, 0),
  cameraKey: 'collision',
};

// ── 6. Pendulum ────────────────────────────────────────────────────────────
function buildPendulumScene(params: ExperimentParams): SceneDocument {
  const length = num(params, 'length', 0.75);
  const theta = (10 * Math.PI) / 180;
  const pivot: Vec3 = [0, 3.2, 0];
  const pivotEntity = createRigidBodyEntity({
    id: 'pivot',
    name: 'Pivot',
    shape: 'box',
    size: [0.2, 0.2, 0.2],
    position: pivot,
    bodyType: 'fixed',
    material: 'steel',
    color: '#94A3B8',
    visualMaterialId: 'metal',
  });
  const bob = createRigidBodyEntity({
    id: 'bob',
    name: 'Pendulum bob',
    shape: 'sphere',
    size: [0.16, 0.16, 0.16],
    position: [pivot[0] + Math.sin(theta) * length, pivot[1] - Math.cos(theta) * length, 0],
    material: { density: 1000, friction: 0.1, restitution: 0.1 },
    color: '#F97316',
    visualMaterialId: 'glossy',
    mass: 0.5,
  });
  const constraint = createConstraint({
    id: 'rope',
    type: 'rope',
    a: 'pivot',
    b: 'bob',
    maxLength: length,
  });
  return baseMechanicsDoc({
    name: 'Experiment: Pendulum period',
    seed: 106,
    entities: [pivotEntity, bob],
    constraints: [constraint],
    camera: { target: [0, pivot[1] - length * 0.5, 0], distance: 7.5, azimuth: 0.15, polar: 1.2 },
  });
}

const pendulumExperiment: ExperimentDef = {
  id: 'pendulum-period',
  order: 6,
  title: localize('دورهٔ آونگ', 'Pendulum period'),
  goal: localize(
    'طول آونگ را عوض کن و دورهٔ T = 2π√(L/g) را اندازه بگیر.',
    'Change the pendulum length and measure T = 2π√(L/g).',
  ),
  why: localize(
    'برای دامنهٔ کوچک (زیر 15 درجه) دوره فقط به طول و گرانش بستگی دارد، نه جرم. در دامنه‌های بزرگ دوره کمی بیشتر می‌شود (60° حدود 7٪).',
    'For small swings (under 15°) the period depends only on length and gravity, not mass. Large swings take a little longer (60° is about 7% more).',
  ),
  commonMistake: localize(
    'فکر می‌کنیم آونگ سنگین‌تر سریع‌تر یا کندتر است؛ جرم روی دوره اثر ندارد.',
    'We think a heavier bob swings slower or faster; mass does not affect the period.',
  ),
  hint: localize(
    'بگذار آونگ دست‌کم دو بار از نقطهٔ وسط رد شود تا دوره اندازه‌گیری شود.',
    'Let the pendulum cross the centre at least twice so its period can be measured.',
  ),
  steps: [
    {
      text: localize(
        'آونگ را در 10 درجه ببین و پخش را بزن.',
        'See the pendulum at 10° and press play.',
      ),
      highlightEntityId: 'bob',
    },
    {
      text: localize('صبر کن تا یک نوسان کامل تمام شود.', 'Wait for one full swing to finish.'),
      highlightEntityId: 'bob',
      minTimeSec: 2.2,
    },
    {
      text: localize(
        'دورهٔ اندازه‌گیری‌شده را با فرمول مقایسه کن.',
        'Compare the measured period with the formula.',
      ),
      passCheckId: 'period',
    },
  ],
  variables: [numVariable('length', 'طول آونگ', 'Pendulum length', 'm', 0.4, 2, 0.05, 0.75)],
  checks: [
    {
      id: 'period',
      quantity: 'period',
      label: localize('دورهٔ آونگ', 'Pendulum period'),
      unit: 's',
      formula: localize('T = 2π√(L/g) — تقریب دامنهٔ کوچک', 'T = 2π√(L/g) — small-angle limit'),
      analytic: (params) => pendulumPeriod(num(params, 'length', 0.75), G),
      measuredKey: 'period',
      tolerancePct: MECHANICS_CONFIG.tests.pendulumTolerancePct,
    },
  ],
  buildScene: buildPendulumScene,
  cameraKey: 'pendulum',
};

// ── 7. Spring oscillator ───────────────────────────────────────────────────
function buildSpringScene(params: ExperimentParams): SceneDocument {
  const mass = num(params, 'mass', 1);
  const stiffness = num(params, 'stiffness', 50);
  const restLength = 1;
  const anchor = createRigidBodyEntity({
    id: 'anchor',
    name: 'Wall anchor',
    shape: 'box',
    size: [0.25, 0.5, 0.5],
    position: [0, 1.5, 0],
    bodyType: 'fixed',
    material: 'steel',
    color: '#94A3B8',
    visualMaterialId: 'metal',
  });
  const block = createRigidBodyEntity({
    id: 'mass',
    name: 'Oscillator mass',
    shape: 'box',
    size: [0.42, 0.42, 0.42],
    position: [restLength + 0.4, 1.5, 0],
    material: { density: 500, friction: 0.2, restitution: 0 },
    color: '#7C3AED',
    visualMaterialId: 'glossy',
    mass,
  });
  const constraint = createConstraint({
    id: 'spring',
    type: 'spring',
    a: 'anchor',
    b: 'mass',
    restLength,
    stiffness,
    damping: 0,
  });
  return baseMechanicsDoc({
    name: 'Experiment: Spring oscillator',
    seed: 107,
    gravity: ZERO_GRAVITY,
    entities: [anchor, block],
    constraints: [constraint],
    camera: { target: [0.8, 1.5, 0], distance: 6, azimuth: 0.2, polar: 1.15 },
  });
}

const springExperiment: ExperimentDef = {
  id: 'spring-oscillator',
  order: 7,
  title: localize('نوسانگر فنر', 'Spring oscillator'),
  goal: localize(
    'جرم و سختی فنر را عوض کن و دورهٔ T = 2π√(m/k) را اندازه بگیر.',
    'Change mass and spring stiffness and measure T = 2π√(m/k).',
  ),
  why: localize(
    'فنر ایده‌آل نیروی F = −k(x−x₀) دارد؛ انرژی بین جنبشی و کشسانی فنر جابه‌جا می‌شود. این صحنه بدون گرانش است تا حرکت فقط یک‌بعدی بماند.',
    'An ideal spring applies F = −k(x−x₀); energy trades between kinetic and spring potential. This scene has no gravity so motion stays one-dimensional.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم فنر سخت‌تر همیشه دورهٔ بلندتری دارد؛ k بزرگ‌تر دوره را کوتاه‌تر می‌کند.',
    'We think a stiffer spring always has a longer period; larger k makes the period shorter.',
  ),
  hint: localize(
    'صبر کن تا جرم دست‌کم دو بار از نقطهٔ تعادل بگذرد.',
    'Wait for the mass to cross equilibrium at least twice.',
  ),
  steps: [
    {
      text: localize('فنر کشیده را ببین و پخش را بزن.', 'See the stretched spring and press play.'),
      highlightEntityId: 'mass',
    },
    {
      text: localize(
        'جرم و سختی فنر را تغییر بده و دوباره اندازه بگیر.',
        'Change mass and stiffness and measure again.',
      ),
      highlightEntityId: 'mass',
      minTimeSec: 1.2,
    },
    {
      text: localize(
        'دورهٔ اندازه‌گیری‌شده را با فرمول مقایسه کن.',
        'Compare the measured period with the formula.',
      ),
      passCheckId: 'period',
    },
  ],
  variables: [
    numVariable('mass', 'جرم', 'Mass', 'kg', 0.5, 2, 0.1, 1),
    numVariable('stiffness', 'سختی فنر', 'Spring stiffness', 'N/m', 20, 100, 5, 50),
  ],
  checks: [
    {
      id: 'period',
      quantity: 'period',
      label: localize('دورهٔ نوسان', 'Oscillation period'),
      unit: 's',
      formula: localize('T = 2π√(m/k)', 'T = 2π√(m/k)'),
      analytic: (params) => springPeriod(num(params, 'mass', 1), num(params, 'stiffness', 50)),
      measuredKey: 'period',
      tolerancePct: MECHANICS_CONFIG.tests.springTolerancePct,
    },
  ],
  buildScene: buildSpringScene,
  cameraKey: 'spring',
};

// ── 8. Torque and balance ──────────────────────────────────────────────────
function buildTorqueScene(params: ExperimentParams): SceneDocument {
  const m1 = num(params, 'm1', 2);
  const m2 = num(params, 'm2', 1);
  const d1 = num(params, 'd1', 1);
  const d2 = num(params, 'd2', 2);
  const fulcrum = createRigidBodyEntity({
    id: 'fulcrum',
    name: 'Fulcrum',
    shape: 'box',
    size: [0.5, 0.9, 0.7],
    position: [0, 0.45, 0],
    bodyType: 'fixed',
    material: 'steel',
    color: '#64748B',
    visualMaterialId: 'metal',
  });
  const plank = createRigidBodyEntity({
    id: 'plank',
    name: 'Seesaw plank',
    shape: 'box',
    size: [4.2, 0.12, 1],
    position: [0, 1.0, 0],
    material: 'wood',
    color: '#B45309',
    visualMaterialId: 'wood',
    mass: 1,
  });
  const massA = createRigidBodyEntity({
    id: 'mass-a',
    name: 'Mass A',
    shape: 'box',
    size: [0.5, 0.3, 0.5],
    position: [-d1, 1.0 + 0.06 + 0.15, 0],
    material: 'rubber',
    color: '#DC2626',
    visualMaterialId: 'rubber',
    mass: m1,
  });
  const massB = createRigidBodyEntity({
    id: 'mass-b',
    name: 'Mass B',
    shape: 'box',
    size: [0.5, 0.3, 0.5],
    position: [d2, 1.0 + 0.06 + 0.15, 0],
    material: 'steel',
    color: '#2563EB',
    visualMaterialId: 'metal',
    mass: m2,
  });
  const constraints: ConstraintIR[] = [
    createConstraint({
      id: 'hinge',
      type: 'hinge',
      a: 'fulcrum',
      b: 'plank',
      anchorA: [0, 0.55, 0],
      anchorB: [0, 0, 0],
      axis: [0, 0, 1],
    }),
    createConstraint({
      id: 'fix-a',
      type: 'fixed',
      a: 'plank',
      b: 'mass-a',
      anchorA: [-d1, 0.21, 0],
      anchorB: [0, 0, 0],
    }),
    createConstraint({
      id: 'fix-b',
      type: 'fixed',
      a: 'plank',
      b: 'mass-b',
      anchorA: [d2, 0.21, 0],
      anchorB: [0, 0, 0],
    }),
  ];
  return baseMechanicsDoc({
    name: 'Experiment: Torque and balance',
    seed: 108,
    entities: [fulcrum, plank, massA, massB],
    constraints,
    camera: { target: [0, 1.1, 0], distance: 8, azimuth: 0.2, polar: 1.15 },
  });
}

const torqueExperiment: ExperimentDef = {
  id: 'torque-balance',
  order: 8,
  title: localize('گشتاور و تعادل', 'Torque and balance'),
  goal: localize(
    'جرم‌ها و فاصله‌ها را طوری بچین که ترازو متعادل بماند: m₁d₁ = m₂d₂.',
    'Arrange masses and distances so the seesaw balances: m₁d₁ = m₂d₂.',
  ),
  why: localize(
    'گشتاور τ = r·F است؛ برای تعادل، گشتاور دو طرف باید برابر باشد. وزن به سمت پایین اثر می‌کند و فاصلهٔ بازوی اهرم تعیین‌کننده است.',
    'Torque is τ = r·F; balance requires equal torques on both sides. Weight acts downward and the lever arm is what matters.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم فقط جرم مهم است؛ جرم دورتر گشتاور بیشتری می‌سازد.',
    'We think only mass matters; a mass farther from the pivot creates more torque.',
  ),
  hint: localize(
    'با m₁ = 2 و d₁ = 1 برای تعادل به m₂ = 1 و d₂ = 2 نیاز داری.',
    'With m₁ = 2 and d₁ = 1, balance needs m₂ = 1 and d₂ = 2.',
  ),
  steps: [
    {
      text: localize(
        'ترازوی متعادل را ببین و پخش را بزن.',
        'See the balanced seesaw and press play.',
      ),
      highlightEntityId: 'plank',
    },
    {
      text: localize(
        'یک جرم را جابه‌جا کن و ببین چطور کج می‌شود.',
        'Move one mass and watch it tilt.',
      ),
      highlightEntityId: 'mass-a',
      minTimeSec: 0.6,
    },
    {
      text: localize('تعادل را با m₁d₁ = m₂d₂ برقرار کن.', 'Restore balance with m₁d₁ = m₂d₂.'),
      passCheckId: 'netTorque',
    },
  ],
  variables: [
    numVariable('m1', 'جرم A', 'Mass A', 'kg', 0.5, 5, 0.1, 2),
    numVariable('m2', 'جرم B', 'Mass B', 'kg', 0.5, 5, 0.1, 1),
    numVariable('d1', 'بازوی A', 'Arm A', 'm', 0.4, 1.8, 0.1, 1),
    numVariable('d2', 'بازوی B', 'Arm B', 'm', 0.4, 1.8, 0.1, 2),
  ],
  checks: [
    {
      id: 'tauLeft',
      quantity: 'tauLeft',
      label: localize('گشتاور سمت A', 'Torque from side A'),
      unit: 'N·m',
      formula: localize('τ = r·F = d·m·g', 'τ = r·F = d·m·g'),
      analytic: (params) => num(params, 'm1', 2) * G * num(params, 'd1', 1),
      measuredKey: 'tauLeft',
      tolerancePct: 2.5,
    },
    {
      id: 'tauRight',
      quantity: 'tauRight',
      label: localize('گشتاور سمت B', 'Torque from side B'),
      unit: 'N·m',
      formula: localize('τ = r·F = d·m·g', 'τ = r·F = d·m·g'),
      analytic: (params) => num(params, 'm2', 1) * G * num(params, 'd2', 2),
      measuredKey: 'tauRight',
      tolerancePct: 2.5,
    },
    {
      id: 'netTorque',
      quantity: 'netTorque',
      label: localize('گشتاور خالص', 'Net torque'),
      unit: 'N·m',
      formula: localize('τ_net = τ_A − τ_B = 0', 'τ_net = τ_A − τ_B = 0'),
      analytic: () => 0,
      measuredKey: 'netTorque',
      toleranceAbs: 0.15,
      toleranceUnit: 'N·m',
    },
  ],
  buildScene: buildTorqueScene,
  cameraKey: 'torque',
};

// ── 9. Center of mass ──────────────────────────────────────────────────────
function buildComScene(_params: ExperimentParams): SceneDocument {
  const support = createRigidBodyEntity({
    id: 'support',
    name: 'Support point',
    shape: 'box',
    size: [0.35, 0.8, 0.35],
    position: [0, 0.4, 0],
    bodyType: 'fixed',
    material: 'steel',
    color: '#64748B',
    visualMaterialId: 'metal',
  });
  const compound = createRigidBodyEntity({
    id: 'compound',
    name: 'Compound bar',
    shape: 'box',
    size: [2.0, 0.4, 0.8],
    position: [0, 1.0, 0],
    material: 'wood',
    color: '#B45309',
    visualMaterialId: 'wood',
    colliders: [
      { id: 'left', shape: 'box', size: [1.2, 0.4, 0.6], offset: [-0.4, 0, 0] },
      { id: 'right', shape: 'box', size: [0.6, 0.4, 0.6], offset: [0.8, 0, 0] },
    ],
  });
  return baseMechanicsDoc({
    name: 'Experiment: Center of mass',
    seed: 109,
    entities: [support, compound],
    camera: { target: [0, 1.0, 0], distance: 5.5, azimuth: 0.2, polar: 1.18 },
  });
}

const comExperiment: ExperimentDef = {
  id: 'center-of-mass',
  order: 9,
  title: localize('مرکز جرم', 'Center of mass'),
  goal: localize(
    'ببین جسم مرکب روی تکیه‌گاه می‌ماند چون مرکز جرمش بالای تکیه‌گاه است.',
    'See the compound body balance because its center of mass sits above the support.',
  ),
  why: localize(
    'مرکز جرم میانگین وزنی موقعیت‌هاست: x_cm = Σmᵢxᵢ / Σmᵢ. اگر تصویر مرکز جرم بیرون از سطح تکیه‌گاه بیفتد جسم واژگون می‌شود.',
    'Center of mass is the mass-weighted average position: x_cm = Σmᵢxᵢ / Σmᵢ. If its projection leaves the support footprint, the body tips over.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم مرکز جرم همیشه وسط شکل است؛ با جرم‌های نامساوی به سمت بخش سنگین‌تر می‌رود.',
    'We think center of mass is always the shape’s middle; with unequal mass it shifts toward the heavier part.',
  ),
  hint: localize(
    'علامت مرکز جرم را ببین: دقیقاً بالای تکیه‌گاه است.',
    'Look at the center-of-mass marker: it sits directly above the support.',
  ),
  steps: [
    {
      text: localize(
        'جسم مرکب را روی تکیه‌گاه ببین و پخش را بزن.',
        'See the compound body on its support and press play.',
      ),
      highlightEntityId: 'compound',
    },
    {
      text: localize(
        'علامت مرکز جرم را بالای تکیه‌گاه تماشا کن.',
        'Watch the center-of-mass marker above the support.',
      ),
      highlightEntityId: 'compound',
      minTimeSec: 0.8,
    },
    {
      text: localize(
        'انحراف مرکز جرم و کجی را بررسی کن.',
        'Check the center-of-mass offset and tilt.',
      ),
      passCheckId: 'comX',
    },
  ],
  variables: [],
  checks: [
    {
      id: 'comX',
      quantity: 'comX',
      label: localize('انحراف افقی مرکز جرم', 'Center-of-mass horizontal offset'),
      unit: 'm',
      formula: localize('x_cm = Σmᵢxᵢ / Σmᵢ = 0', 'x_cm = Σmᵢxᵢ / Σmᵢ = 0'),
      analytic: () => 0,
      measuredKey: 'comX',
      toleranceAbs: 0.06,
      toleranceUnit: 'm',
    },
    {
      id: 'tilt',
      quantity: 'tiltDeg',
      label: localize('کجی جسم', 'Body tilt'),
      unit: '°',
      formula: localize('زاویه = 0° در تعادل', 'angle = 0° at balance'),
      analytic: () => 0,
      measuredKey: 'tiltDeg',
      toleranceAbs: 4,
      toleranceUnit: '°',
    },
  ],
  buildScene: buildComScene,
  cameraKey: 'com',
};

// ── 10. Friction and stopping distance ────────────────────────────────────
function buildFrictionScene(params: ExperimentParams): SceneDocument {
  const material = materialName(str(params, 'material', 'rubber'));
  const preset = MATERIAL_PRESETS[material];
  const speed = num(params, 'speed', 5);
  const distance = frictionStoppingDistance(speed, preset.friction, G);
  const floorLength = Math.max(20, distance * 1.3 + 8);
  const floorCenterX = floorLength / 2 - 4;
  const floor = createFloorEntity({
    id: 'floor',
    size: [floorLength, 0.5, 6],
    position: [floorCenterX, -0.25, 0],
    friction: preset.friction,
    restitution: preset.restitution,
  });
  const block = createRigidBodyEntity({
    id: 'block',
    name: 'Sliding block',
    shape: 'box',
    size: [0.8, 0.4, 0.8],
    position: [0, 0.2, 0],
    velocity: [speed, 0, 0],
    material: {
      density: preset.density,
      friction: preset.friction,
      restitution: preset.restitution,
    },
    color: preset.color,
    visualMaterialId: preset.visual,
    mass: 1,
  });
  return baseMechanicsDoc({
    name: 'Experiment: Friction stopping distance',
    seed: 110,
    entities: [floor, block],
    camera: {
      target: [Math.min(distance * 0.45, 25), 0.8, 0],
      distance: Math.max(12, Math.min(distance * 0.9, 45)),
      azimuth: 0.25,
      polar: 1.2,
    },
  });
}

const frictionExperiment: ExperimentDef = {
  id: 'friction-stop',
  order: 10,
  title: localize('اصطکاک و فاصلهٔ توقف', 'Friction and stopping distance'),
  goal: localize(
    'فاصلهٔ توقف بلوک روی یخ و لاستیک را با d = v²/(2μg) مقایسه کن.',
    'Compare the block’s stopping distance on ice and rubber with d = v²/(2μg).',
  ),
  why: localize(
    'نیروی اصطکاک جنبشی μmg است و شتاب کندشونده μg می‌دهد؛ با v² = 2ad فاصلهٔ توقف به دست می‌آید. جرم حذف می‌شود.',
    'Kinetic friction is μmg, giving deceleration μg; with v² = 2ad we get the stopping distance. Mass cancels out.',
  ),
  commonMistake: localize(
    'فکر می‌کنیم جسم سنگین‌تر دورتر می‌رود؛ با اصطکاک ثابت، فاصله مستقل از جرم است.',
    'We think a heavier block slides farther; with the same friction coefficient, distance is independent of mass.',
  ),
  hint: localize(
    'یخ کم‌اصطکاک است و خیلی دورتر از لاستیک می‌رود؛ صبر کن تا کامل بایستد.',
    'Ice has low friction and slides much farther than rubber; wait until it stops.',
  ),
  steps: [
    {
      text: localize('بلوک روی یخ را ببین و پخش را بزن.', 'See the block on ice and press play.'),
      highlightEntityId: 'block',
    },
    {
      text: localize(
        'جنس سطح را عوض کن و تفاوت را ببین.',
        'Switch the surface material and see the difference.',
      ),
      highlightEntityId: 'floor',
      minTimeSec: 0.8,
    },
    {
      text: localize(
        'فاصلهٔ توقف را با فرمول مقایسه کن.',
        'Compare the stopping distance with the formula.',
      ),
      passCheckId: 'stoppingDistance',
    },
  ],
  variables: [
    materialVariable('rubber'),
    numVariable('speed', 'سرعت اولیه', 'Initial speed', 'm/s', 1, 8, 0.5, 5),
  ],
  checks: [
    {
      id: 'stoppingDistance',
      quantity: 'stopDistance',
      label: localize('فاصلهٔ توقف', 'Stopping distance'),
      unit: 'm',
      formula: localize('d = v² / (2μg)', 'd = v² / (2μg)'),
      analytic: (params) =>
        frictionStoppingDistance(
          num(params, 'speed', 5),
          MATERIAL_PRESETS[materialName(str(params, 'material', 'rubber'))].friction,
          G,
        ),
      measuredKey: 'stopDistance',
      tolerancePct: 5,
    },
  ],
  buildScene: buildFrictionScene,
  cameraKey: 'friction',
};

export const EXPERIMENTS: readonly ExperimentDef[] = [
  projectileExperiment,
  bounceExperiment,
  inclineExperiment,
  elasticExperiment,
  inelasticExperiment,
  pendulumExperiment,
  springExperiment,
  torqueExperiment,
  comExperiment,
  frictionExperiment,
];

export function createDefaultParams(experiment: ExperimentDef): ExperimentParams {
  const params: Record<string, number | string> = {};
  for (const variable of experiment.variables) {
    params[variable.key] = variable.defaultValue;
  }
  return params;
}

export function experimentById(id: string): ExperimentDef | null {
  return EXPERIMENTS.find((item) => item.id === id) ?? null;
}

export function formulaResult(
  check: ExperimentCheck,
  params: ExperimentParams,
  measurements: Readonly<Record<string, number>>,
): {
  readonly measured: number;
  readonly analytic: number;
  readonly errorPct: number;
  readonly passes: boolean;
  readonly available: boolean;
} {
  const measured = measurements[check.measuredKey];
  const analytic = check.analytic(params);
  const available =
    measured !== undefined && Number.isFinite(measured) && Number.isFinite(analytic);
  if (!available) {
    return {
      measured: Number.NaN,
      analytic,
      errorPct: Number.NaN,
      passes: false,
      available: false,
    };
  }
  const diff = Math.abs(measured - analytic);
  const errorPct = Math.abs(analytic) > 1e-12 ? (diff / Math.abs(analytic)) * 100 : Number.NaN;
  const passes =
    check.tolerancePct !== undefined
      ? errorPct <= check.tolerancePct
      : diff <= (check.toleranceAbs ?? 0.05);
  return { measured, analytic, errorPct, passes, available: true };
}
