import type { MissionDef, MissionCheckContext } from './types';

const both = (f: string, e: string) => ({ fa: f, en: e });

function passed(checkId: string) {
  return (ctx: MissionCheckContext) => ctx.passedChecks.has(checkId);
}

function materialFriction(ctx: MissionCheckContext, id: string): number | null {
  const entity = ctx.doc.entities.find((item) => item.id === id);
  if (!entity || typeof entity.material === 'string') {
    return null;
  }
  if (entity.material && typeof entity.material === 'object') {
    return entity.material.friction;
  }
  return null;
}

function dynamicBoxes(ctx: MissionCheckContext) {
  return ctx.doc.entities.filter(
    (entity) =>
      entity.kind === 'rigid-body' &&
      (entity.bodyType ?? 'dynamic') === 'dynamic' &&
      entity.appearance.shape === 'box',
  );
}

export const MISSIONS: readonly MissionDef[] = [
  {
    id: 'projectile-range',
    title: both('برد پرتابه را اندازه بگیر', 'Measure projectile range'),
    goal: both(
      'در آزمایش پرتابه زاویه را طوری تنظیم کن که برد اندازه‌گیری‌شده در ۲٪ فرمول باشد.',
      'In the projectile experiment, tune the angle until measured range is within 2% of the formula.',
    ),
    law: both(
      'مستقل بودن حرکت افقی و عمودی؛ R = v²sin(2θ)/g',
      'Independence of horizontal and vertical motion; R = v²sin(2θ)/g',
    ),
    realWorld: both(
      'پرتاب توپ بسکتبال یا آب‌پاشی در باغ.',
      'Throwing a basketball or watering a garden.',
    ),
    hints: [
      both(
        'زاویهٔ ۴۵ درجه در خأل بیشترین برد را می‌دهد.',
        'In vacuum, 45° gives the maximum range.',
      ),
      both('دکمهٔ پخش را بزن و تا فرود توپ صبر کن.', 'Press play and wait for the ball to land.'),
      both(
        'کارت آزمایش خطای درصدی را نشان می‌دهد؛ اگر بیش از ۲٪ بود زاویه را کمی تغییر بده.',
        'The experiment card shows the error %; if over 2%, adjust the angle slightly.',
      ),
    ],
    experimentId: 'projectile-range',
    check: passed('range'),
  },
  {
    id: 'bounce-rubber',
    title: both('ضریب بازگشت لاستیک را پیدا کن', 'Find rubber restitution'),
    goal: both(
      'با توپ لاستیکی ضریب بازگشت را اندازه بگیر؛ باید با مقدار جدول حداکثر ۰٫۰۵ فرق داشته باشد.',
      'Measure restitution with the rubber ball; it must be within 0.05 of the table value.',
    ),
    law: both(
      'e = √(h₂/h₁) از انرژی و ضربه در برخورد',
      'e = √(h₂/h₁) from energy and impact momentum',
    ),
    realWorld: both(
      'توپ تنیس روی زمین و طراحی کفش ورزشی.',
      'A tennis ball on a court and running-shoe cushion design.',
    ),
    hints: [
      both('جنس سطح را روی لاستیک بگذار.', 'Set the surface material to rubber.'),
      both(
        'بگذار توپ یک بار بپرد و به بالاترین نقطه برسد.',
        'Let the ball bounce once and reach the top of its arc.',
      ),
      both(
        'نسبت ارتفاع جهش به ارتفاع رهاسازی را زیر ریشه بگیر.',
        'Take the square root of bounce height over drop height.',
      ),
    ],
    experimentId: 'bounce-restitution',
    check: passed('restitution'),
  },
  {
    id: 'incline-wood',
    title: both('زاویهٔ لغزش چوب را پیدا کن', 'Find wood’s slip angle'),
    goal: both(
      'بلوک چوبی را روی شیب بلغزان و زاویهٔ لغزش بازیابی‌شده را در ۲ درجهٔ tan⁻¹(μ) بگیر.',
      'Slide the wood block and recover a slip angle within 2° of tan⁻¹(μ).',
    ),
    law: both('شرط شروع لغزش: tanθ = μ', 'Slip begins when tanθ = μ'),
    realWorld: both(
      'جعبۀ چوبی روی سطح شیب‌دار بارگیری و رمپ ویلچر.',
      'A wooden crate on a loading ramp and wheelchair ramps.',
    ),
    hints: [
      both('جنس را چوب بگذار؛ μ چوب حدود ۰٫۴ است.', 'Set wood; its μ is about 0.4.'),
      both('زاویهٔ بالاتر از ۲۲ درجه باعث لغزش می‌شود.', 'Angles above 22° make it slide.'),
      both(
        'اگر بلوک حرکت نکرد، زاویه را کمی بیشتر کن.',
        'If the block does not move, raise the angle a little.',
      ),
    ],
    experimentId: 'incline-slip',
    check: (ctx) =>
      ctx.passedChecks.has('slipAngle') &&
      Math.abs((materialFriction(ctx, 'block') ?? 0) - 0.4) < 0.01,
  },
  {
    id: 'incline-rubber',
    title: both('لغزش لاستیک را امتحان کن', 'Try rubber sliding'),
    goal: both(
      'با جنس لاستیکی زاویهٔ لغزش را در ۲ درجهٔ tan⁻¹(μ) اندازه بگیر.',
      'With rubber, measure the slip angle within 2° of tan⁻¹(μ).',
    ),
    law: both(
      'برای سطوح چسبنده به زاویهٔ بزرگ‌تر ۴۲ درجه نیاز است.',
      'Sticky surfaces need a much larger angle, about 42°.',
    ),
    realWorld: both('کفش لاستیکی روی سطح شیب‌دار خیس.', 'Rubber shoe soles on a wet slope.'),
    hints: [
      both('جنس را روی لاستیک بگذار؛ μ حدود ۰٫۹ است.', 'Switch to rubber; μ is about 0.9.'),
      both(
        'زاویه را بالای ۴۵ درجه ببر تا بلوک بلغزد.',
        'Raise the angle above 45° so the block slides.',
      ),
      both('اگر بلوک گیر کرد، زاویه را بیشتر کن.', 'If the block sticks, increase the angle.'),
    ],
    experimentId: 'incline-slip',
    check: (ctx) =>
      ctx.passedChecks.has('slipAngle') &&
      Math.abs((materialFriction(ctx, 'block') ?? 0) - 0.9) < 0.01,
  },
  {
    id: 'elastic-swap',
    title: both('جابه‌جایی سرعت‌ها در برخورد کشسان', 'Velocity swap in an elastic collision'),
    goal: both(
      'برخورد دو توپ هم‌جرم کشسان را اجرا کن و جابه‌جایی کامل سرعت‌ها را ببین.',
      'Run the equal-mass elastic collision and see the full velocity swap.',
    ),
    law: both(
      'پایستگی تکانه و انرژی جنبشی وقتی e = 1',
      'Conservation of momentum and kinetic energy when e = 1',
    ),
    realWorld: both(
      'گوی‌های نیوتن و برخورد توپ‌های بیلیارد.',
      'Newton’s cradle and billiard-ball collisions.',
    ),
    hints: [
      both(
        'پخش را بزن و صبر کن تا برخورد در مرکز صحنه رخ دهد.',
        'Press play and wait for the collision at centre stage.',
      ),
      both(
        'توپ A متوقف می‌شود و توپ B با سرعت ۳ راه می‌افتد.',
        'Ball A stops and ball B leaves at 3 m/s.',
      ),
      both('جدول تکانه باید مقدار ۳ بماند.', 'The momentum show must stay at 3 kg·m/s.'),
    ],
    experimentId: 'elastic-collision',
    check: (ctx) => ctx.passedChecks.has('vBAfter') && ctx.passedChecks.has('momentum'),
  },
  {
    id: 'inelastic-loss',
    title: both('انرژی گم‌شده در برخورد ناکشسان', 'Energy lost in an inelastic collision'),
    goal: both(
      'کاهش انرژی جنبشی را در برخورد ناکشسان اندازه بگیر و با فرمول مقایسه کن.',
      'Measure kinetic-energy loss in the inelastic collision and compare with the formula.',
    ),
    law: both(
      'تکانه پایسته است ولی انرژی جنبشی به گرما می‌رود.',
      'Momentum is conserved, but kinetic energy becomes heat.',
    ),
    realWorld: both(
      'آهن‌ربای دو واگن قطار یا برخورد دو گلولهٔ خمیری.',
      'Train carriage buffers engaging or two lumps of clay meeting.',
    ),
    hints: [
      both(
        'پخش را بزن تا دو توپ به هم برسند و با هم بروند.',
        'Press play so the balls meet and move together.',
      ),
      both('سرعت مشترک باید ۱٫۵ متر بر ثانیه باشد.', 'The common velocity should be 1.5 m/s.'),
      both(
        'انرژی جنبشی از ۴٫۵ ژول به ۲٫۲۵ ژول می‌رسد.',
        'Kinetic energy drops from 4.5 J to 2.25 J.',
      ),
    ],
    experimentId: 'inelastic-collision',
    check: (ctx) => ctx.passedChecks.has('keLoss'),
  },
  {
    id: 'pendulum-2s',
    title: both('آونگی با دورهٔ ۲ ثانیه', 'A pendulum with a 2-second period'),
    goal: both(
      'طول آونگ را طوری انتخاب کن که دورهٔ اندازه‌گیری‌شده در ۲٪ مقدار ۲٫۰ ثانیه باشد.',
      'Choose the pendulum length so the measured period is within 2% of 2.0 s.',
    ),
    law: both(
      'T = 2π√(L/g)؛ برای T = 2s طول حدود 0.994 متر است.',
      'T = 2π√(L/g); for T = 2 s the length is about 0.994 m.',
    ),
    realWorld: both(
      'آونگ ساعت دیواری و تنظیم ضربان.',
      'A wall-clock pendulum and regulating its beat.',
    ),
    hints: [
      both('طول را نزدیک ۱ متر بگذار.', 'Set the length near 1 m.'),
      both(
        'دکمهٔ پخش را بزن و تا دو بار عبور از مرکز صبر کن.',
        'Press play and wait for two centre crossings.',
      ),
      both(
        'وقتی دوره نزدیک ۲ ثانیه شد، کادر خطا سبز می‌شود.',
        'When the period nears 2 s, the error badge turns green.',
      ),
    ],
    experimentId: 'pendulum-period',
    check: (ctx) => {
      const period = ctx.measurements.period;
      return (
        period !== undefined && Number.isFinite(period) && Math.abs(period - 2.0) / 2.0 <= 0.02
      );
    },
  },
  {
    id: 'spring-period',
    title: both('دورهٔ نوسانگر فنر', 'Period of a spring oscillator'),
    goal: both(
      'دورهٔ فنر را با جرم ۱ کیلوگرم و سختی ۵۰ نیوتن بر متر اندازه بگیر و با فرمول مقایسه کن.',
      'Measure the spring period at 1 kg and 50 N/m and compare it with the formula.',
    ),
    law: both('T = 2π√(m/k)', 'T = 2π√(m/k)'),
    realWorld: both(
      'فنر خودرو و آونگ فنری آزمایشگاهی.',
      'Car suspension springs and laboratory spring oscillators.',
    ),
    hints: [
      both('جرم را ۱ و سختی را ۵۰ بگذار.', 'Set mass to 1 and stiffness to 50.'),
      both(
        'صبر کن تا جرم دو بار از نقطهٔ تعادل بگذرد.',
        'Wait for the mass to cross equilibrium twice.',
      ),
      both('دورهٔ مورد انتظار حدود ۰٫۸۸۹ ثانیه است.', 'The expected period is about 0.889 s.'),
    ],
    experimentId: 'spring-oscillator',
    check: passed('period'),
  },
  {
    id: 'torque-balanced',
    title: both('ترازو را متعادل کن', 'Balance the seesaw'),
    goal: both(
      'جرم‌ها و فاصله‌ها را طوری تنظیم کن که گشتاور خالص نزدیک صفر شود.',
      'Adjust masses and distances so the net torque is near zero.',
    ),
    law: both('تعادل اهرم: m₁d₁ = m₂d₂', 'Lever balance: m₁d₁ = m₂d₂'),
    realWorld: both(
      'الاکلنگ پارک و ترازوی دوکفه‌ای.',
      'A playground seesaw and a two-pan balance.',
    ),
    hints: [
      both(
        'در حالت اولیه m₁ = 2 و d₁ = 1 است؛ سمت B گشتاور 1·m₂ دارد.',
        'Initially m₁ = 2 and d₁ = 1; side B has torque 1·m₂.',
      ),
      both(
        'بازوی B را به ۲ متر برسان یا جرم B را دو برابر کن.',
        'Move arm B to 2 m or double mass B.',
      ),
      both('علامت گشتاور خالص باید سبز شود.', 'The net-torque badge should turn green.'),
    ],
    experimentId: 'torque-balance',
    check: passed('netTorque'),
  },
  {
    id: 'com-balance',
    title: both('مرکز جرم را روی تکیه‌گاه نگه دار', 'Keep the center of mass over the support'),
    goal: both(
      'جسم مرکب را متعادل نگه دار تا مرکز جرم در ۶ سانتی‌متری بالای تکیه‌گاه بماند.',
      'Keep the compound body balanced so its center of mass stays within 6 cm above the support.',
    ),
    law: both('x_cm = Σmᵢxᵢ / Σmᵢ و شرط واژگونی', 'x_cm = Σmᵢxᵢ / Σmᵢ and the tip-over condition'),
    realWorld: both(
      'برج‌های کج‌شده و بارگیری متعادل وسایل نقلیه.',
      'Leaning towers and balanced vehicle loading.',
    ),
    hints: [
      both('پخش را بزن و بگذار جسم آرام بگیرد.', 'Press play and let the body settle.'),
      both(
        'علامت زرد مرکز جرم باید عمود بالای تکیه‌گاه باشد.',
        'The yellow COM marker should sit directly above the support.',
      ),
      both('اگر کج شد، دکمهٔ بازنشانی را بزن.', 'If it tilts, press reset.'),
    ],
    experimentId: 'center-of-mass',
    check: (ctx) => ctx.passedChecks.has('comX') && ctx.passedChecks.has('tilt'),
  },
  {
    id: 'friction-rubber-stop',
    title: both('توقف روی لاستیک', 'Stopping on rubber'),
    goal: both(
      'فاصلهٔ توقف بلوک روی لاستیک را در ۵٪ فرمول d = v²/(2μg) اندازه بگیر.',
      'Measure the rubber stopping distance within 5% of d = v²/(2μg).',
    ),
    law: both(
      'شتاب کندشونده μg و فاصلهٔ توقف v²/(2μg)',
      'Deceleration μg and stopping distance v²/(2μg)',
    ),
    realWorld: both(
      'ترمز خودرو و فاصلهٔ توقف در جادهٔ خشک.',
      'Car braking and stopping distance on dry asphalt.',
    ),
    hints: [
      both(
        'جنس را روی لاستیک بگذار؛ μ حدود ۰٫۹ است.',
        'Set the surface to rubber; μ is about 0.9.',
      ),
      both(
        'پخش را بزن و صبر کن تا بلوک کامل بایستد.',
        'Press play and wait until the block stops.',
      ),
      both(
        'فاصلهٔ توقف در سرعت ۵ حدود ۱٫۴ متر است.',
        'At 5 m/s the stopping distance is about 1.4 m.',
      ),
    ],
    experimentId: 'friction-stop',
    check: (ctx) =>
      ctx.passedChecks.has('stoppingDistance') &&
      Math.abs((materialFriction(ctx, 'block') ?? 0) - 0.9) < 0.01,
  },
  {
    id: 'friction-ice-stop',
    title: both('لغزش طولانی روی یخ', 'Long slide on ice'),
    goal: both(
      'فاصلهٔ توقف روی یخ را در ۵٪ فرمول اندازه بگیر و با لاستیک مقایسه کن.',
      'Measure the ice stopping distance within 5% of the formula and compare it with rubber.',
    ),
    law: both(
      'μ یخ حدود ۰٫۰۵ است، پس شتاب کندشونده ده برابر کمتر از لاستیک است.',
      'Ice μ is about 0.05, so deceleration is about eighteen times less than rubber.',
    ),
    realWorld: both(
      'سرخوردن روی پیست یخ و لاستیک زمستانی.',
      'Sliding on an ice rink and winter tyres.',
    ),
    hints: [
      both('جنس را روی یخ بگذار.', 'Set the surface to ice.'),
      both(
        'ممکن است چند ثانیه طول بکشد؛ سرعت شبیه‌سازی را بیشتر کن.',
        'It may take several seconds; use a faster time scale.',
      ),
      both(
        'در سرعت ۵ فاصلهٔ توقف حدود ۲۵ متر است.',
        'At 5 m/s the stopping distance is about 25 m.',
      ),
    ],
    experimentId: 'friction-stop',
    check: (ctx) =>
      ctx.passedChecks.has('stoppingDistance') &&
      Math.abs((materialFriction(ctx, 'block') ?? 0) - 0.05) < 0.01,
  },
  {
    id: 'sandbox-tower',
    title: both('برج ۶ جعبه‌ای پایدار', 'Stable 6-box tower'),
    goal: both(
      'در صحنهٔ آزاد دست‌کم ۶ جعبه را روی هم بچین و ۵ ثانیه آرام نگه دار.',
      'In the free scene, stack at least 6 boxes and keep them still for 5 seconds.',
    ),
    law: both(
      'مرکز جرم باید داخل سطح اتکا بماند و اصطکاک مانع لغزش شود.',
      'The center of mass must stay over the support and friction prevents sliding.',
    ),
    realWorld: both(
      'چیدن جعبه‌های انبار و بلوک‌های بازی.',
      'Stacking warehouse crates and toy blocks.',
    ),
    hints: [
      both(
        'از الگوی «برج» در صحنهٔ آزاد استفاده کن یا جعبه‌ها را وسط‌چین بگذار.',
        'Use the Tower template or place boxes centred on each other.',
      ),
      both(
        'جعبه‌ها را دقیقاً روی هم قرار بده تا کج نشوند.',
        'Align boxes directly on top of each other so they do not tilt.',
      ),
      both(
        'صبر کن تا سرعت همهٔ جعبه‌ها زیر ۰٫۰۵ متر بر ثانیه برسد.',
        'Wait until every box is slower than 0.05 m/s.',
      ),
    ],
    experimentId: null,
    holdSec: 5,
    check: (ctx) => {
      const boxes = dynamicBoxes(ctx);
      if (boxes.length < 6) {
        return false;
      }
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const box of boxes) {
        const transform = ctx.transforms.get(box.id);
        const velocity = ctx.velocities.get(box.id);
        if (!transform || !velocity) {
          return false;
        }
        if (Math.hypot(velocity[0], velocity[1], velocity[2]) > 0.05) {
          return false;
        }
        minY = Math.min(minY, transform.position[1]);
        maxY = Math.max(maxY, transform.position[1]);
      }
      return maxY - minY >= 1.1;
    },
  },
  {
    id: 'sandbox-drop',
    title: both('سقوط آزاد و توقف', 'Free fall and stop'),
    goal: both(
      'یک توپ را در صحنهٔ آزاد رها کن و ببین پس از چند جهش آرام می‌گیرد.',
      'Drop a ball in the free scene and watch it settle after a few bounces.',
    ),
    law: both(
      'گرانش شتاب g می‌دهد و ضریب بازگشت انرژی جهش را کم می‌کند.',
      'Gravity gives acceleration g and restitution damps each bounce.',
    ),
    realWorld: both(
      'انداختن توپ روی زمین و ضربهٔ فنر خودرو.',
      'Dropping a ball and a car suspension settling after a bump.',
    ),
    hints: [
      both(
        'توپ را از ارتفاع کم رها کن تا سریع‌تر بایستد.',
        'Drop the ball from low height to settle quickly.',
      ),
      both('جنس لاستیک جهش بیشتری از فوم دارد.', 'Rubber bounces more than foam.'),
      both('صبر کن تا سرعت توپ نزدیک صفر شود.', 'Wait until the ball speed is near zero.'),
    ],
    experimentId: null,
    holdSec: 1,
    check: (ctx) => {
      const balls = ctx.doc.entities.filter(
        (entity) =>
          entity.kind === 'rigid-body' &&
          (entity.bodyType ?? 'dynamic') === 'dynamic' &&
          entity.appearance.shape === 'sphere',
      );
      for (const ball of balls) {
        const transform = ctx.transforms.get(ball.id);
        const velocity = ctx.velocities.get(ball.id);
        if (!transform || !velocity) {
          continue;
        }
        if (Math.hypot(velocity[0], velocity[1], velocity[2]) < 0.05 && transform.position[1] < 3) {
          return true;
        }
      }
      return false;
    },
  },
];

export function missionById(id: string): MissionDef | null {
  return MISSIONS.find((mission) => mission.id === id) ?? null;
}

export const MISSION_UI_STRINGS = Object.freeze({
  lawLabel: both('قانون', 'Law'),
  exampleLabel: both('در دنیای واقعی', 'In the real world'),
  hintLabel: both('راهنما', 'Hint'),
  completeLabel: both('انجام شد', 'Complete'),
  celebrations: both('آفرین! مأموریت انجام شد.', 'Nice! Mission complete.'),
});
