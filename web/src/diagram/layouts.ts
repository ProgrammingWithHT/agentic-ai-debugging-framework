/**
 * Where everything in the diagram goes. `wide` follows the original figure. `medium`
 * and `slim` hold the same boxes and arrows, rearranged for narrow windows and phones.
 * All numbers are canvas units; the canvas is scaled to the width of its container.
 */
export type NodeId =
  | 'side' | 'core' | 'human' | 'title'
  | 'confidence' | 'load' | 'risk'
  | 'tagHigh' | 'tagLow' | 'tagSafe' | 'tagUnsafe'
  | 'verify' | 'stop' | 'policy'
  | 'state1' | 'state2' | 'state3' | 'state4'
  | 'feedback' | 'telemetry' | 'outcomes';

export type EdgeId =
  | 'human-core' | 'human-frame'
  | 'core-confidence' | 'core-load' | 'core-risk' | 'core-human'
  | 'confidence-policy' | 'load-policy'
  | 'risk-low' | 'low-policy' | 'risk-high' | 'high-verify'
  | 'verify-safe' | 'safe-policy' | 'verify-stop'
  | 'policy-1' | 'policy-2' | 'policy-3' | 'policy-4'
  | 'state-feedback' | 'feedback-frame' | 'state-telemetry' | 'telemetry-frame';

export type Box = [x: number, y: number, width: number, height: number];
export type Point = [x: number, y: number];

export interface Layout {
  name: 'wide' | 'medium' | 'slim';
  width: number;
  height: number;
  nodes: Partial<Record<NodeId, Box>>;
  /** Dashed outlines: the whole framework, and the policy engine with its states. */
  frames: Box[];
  octagon: Point;
  edges: Partial<Record<EdgeId, Point[]>>;
  /** Edges that only pass through and end without an arrowhead. */
  plain: EdgeId[];
}

const wide: Layout = {
  name: 'wide',
  width: 1000,
  height: 744,
  nodes: {
    side: [6, 122, 27, 412],
    core: [42, 14, 58, 616],
    human: [292, 14, 440, 98],
    title: [262, 137, 516, 31],
    confidence: [190, 222, 190, 188],
    load: [387, 222, 211, 188],
    risk: [605, 222, 179, 134],
    tagHigh: [808, 226, 92, 27],
    tagLow: [649, 376, 92, 27],
    tagSafe: [750, 370, 84, 38],
    tagUnsafe: [897, 346, 96, 32],
    verify: [800, 284, 192, 56],
    stop: [846, 404, 146, 82],
    policy: [258, 443, 482, 56],
    state1: [190, 525, 158, 95],
    state2: [356, 525, 158, 95],
    state3: [522, 525, 158, 95],
    state4: [688, 525, 158, 95],
    feedback: [105, 306, 66, 64],
    telemetry: [882, 150, 112, 40],
    outcomes: [6, 646, 988, 92],
  },
  frames: [
    [178, 152, 678, 478],
    [178, 461, 678, 169],
  ],
  octagon: [885, 384],
  edges: {
    'human-core': [[292, 52], [100, 52]],
    'human-frame': [[520, 112], [520, 137]],
    'core-confidence': [[100, 189], [285, 189], [285, 222]],
    'core-load': [[100, 189], [493, 189], [493, 222]],
    'core-risk': [[100, 189], [695, 189], [695, 222]],
    'core-human': [[100, 189], [868, 189], [868, 52], [732, 52]],
    'confidence-policy': [[285, 410], [285, 426], [422, 426], [422, 443]],
    'load-policy': [[493, 410], [493, 443]],
    'risk-low': [[695, 356], [695, 376]],
    'low-policy': [[695, 403], [695, 443]],
    'risk-high': [[784, 239], [808, 239]],
    'high-verify': [[900, 239], [930, 239], [930, 284]],
    'verify-safe': [[800, 312], [792, 312], [792, 370]],
    'safe-policy': [[792, 408], [792, 471], [740, 471]],
    'verify-stop': [[885, 340], [885, 367]],
    'policy-1': [[492, 499], [492, 511], [269, 511], [269, 525]],
    'policy-2': [[492, 499], [492, 511], [435, 511], [435, 525]],
    'policy-3': [[506, 499], [506, 511], [601, 511], [601, 525]],
    'policy-4': [[506, 499], [506, 511], [767, 511], [767, 525]],
    'state-feedback': [[190, 572], [138, 572], [138, 370]],
    'feedback-frame': [[138, 306], [138, 206], [178, 206]],
    'state-telemetry': [[846, 590], [996, 590], [996, 206]],
    'telemetry-frame': [[996, 206], [707, 206]],
  },
  plain: ['risk-low', 'risk-high', 'verify-safe', 'state-telemetry'],
};

const medium: Layout = {
  name: 'medium',
  width: 700,
  height: 902,
  nodes: {
    side: [6, 140, 25, 430],
    core: [38, 10, 50, 736],
    human: [146, 10, 404, 98],
    title: [166, 128, 480, 31],
    confidence: [128, 208, 180, 200],
    load: [314, 208, 190, 200],
    risk: [510, 208, 176, 132],
    tagLow: [510, 390, 82, 27],
    tagHigh: [600, 390, 86, 27],
    policy: [128, 454, 278, 60],
    tagSafe: [421, 465, 82, 38],
    verify: [516, 441, 170, 78],
    tagUnsafe: [614, 524, 74, 32],
    stop: [516, 576, 170, 80],
    state1: [128, 546, 178, 88],
    state2: [316, 546, 178, 88],
    state3: [128, 652, 178, 88],
    state4: [316, 652, 178, 88],
    feedback: [92, 300, 22, 200],
    telemetry: [516, 678, 170, 36],
    outcomes: [6, 766, 688, 130],
  },
  frames: [[118, 143, 576, 607]],
  octagon: [601, 557],
  edges: {
    'human-core': [[146, 48], [88, 48]],
    'human-frame': [[348, 108], [348, 128]],
    'core-confidence': [[88, 180], [218, 180], [218, 208]],
    'core-load': [[88, 180], [409, 180], [409, 208]],
    'core-risk': [[88, 180], [598, 180], [598, 208]],
    'core-human': [[88, 180], [676, 180], [676, 48], [550, 48]],
    'confidence-policy': [[218, 408], [218, 454]],
    'load-policy': [[409, 408], [409, 420], [300, 420], [300, 454]],
    'risk-low': [[551, 340], [551, 390]],
    'low-policy': [[551, 417], [551, 432], [366, 432], [366, 454]],
    'risk-high': [[643, 340], [643, 390]],
    'high-verify': [[643, 417], [643, 441]],
    'verify-safe': [[516, 484], [503, 484]],
    'safe-policy': [[421, 484], [406, 484]],
    'verify-stop': [[601, 519], [601, 541]],
    'policy-1': [[217, 514], [217, 546]],
    'policy-2': [[360, 514], [360, 546]],
    'policy-3': [[311, 514], [311, 642], [217, 642], [217, 652]],
    'policy-4': [[311, 514], [311, 642], [405, 642], [405, 652]],
    'state-feedback': [[128, 696], [103, 696], [103, 500]],
    'feedback-frame': [[103, 300], [103, 195], [118, 195]],
    'state-telemetry': [[494, 696], [516, 696]],
    'telemetry-frame': [[686, 696], [697, 696], [697, 195], [610, 195]],
  },
  plain: ['risk-low', 'risk-high', 'verify-safe', 'state-telemetry'],
};

const slim: Layout = {
  name: 'slim',
  width: 360,
  height: 1548,
  nodes: {
    human: [8, 8, 344, 108],
    side: [8, 138, 344, 27],
    core: [8, 165, 344, 60],
    title: [22, 250, 316, 46],
    confidence: [20, 322, 320, 131],
    load: [20, 465, 320, 152],
    risk: [20, 629, 320, 113],
    tagHigh: [48, 762, 92, 27],
    tagLow: [250, 762, 88, 27],
    verify: [20, 810, 146, 78],
    tagUnsafe: [169, 817, 82, 30],
    stop: [184, 874, 122, 100],
    tagSafe: [44, 910, 98, 38],
    policy: [20, 1000, 320, 62],
    state1: [20, 1090, 154, 98],
    state2: [186, 1090, 154, 98],
    state3: [20, 1212, 154, 98],
    state4: [186, 1212, 154, 98],
    feedback: [20, 1336, 154, 30],
    telemetry: [186, 1336, 154, 30],
    outcomes: [8, 1386, 344, 156],
  },
  frames: [[4, 273, 352, 1051]],
  octagon: [245, 855],
  edges: {
    'human-core': [[180, 116], [180, 138]],
    'human-frame': [[180, 225], [180, 250]],
    'core-confidence': [[180, 296], [180, 309], [12, 309], [12, 383], [20, 383]],
    'core-load': [[180, 296], [180, 309], [12, 309], [12, 541], [20, 541]],
    'core-risk': [[180, 296], [180, 309], [12, 309], [12, 686], [20, 686]],
    'confidence-policy': [[340, 383], [348, 383], [348, 1031], [340, 1031]],
    'load-policy': [[340, 541], [348, 541], [348, 1031], [340, 1031]],
    'risk-low': [[322, 742], [322, 762]],
    'low-policy': [[322, 789], [322, 1000]],
    'risk-high': [[94, 742], [94, 762]],
    'high-verify': [[94, 789], [94, 810]],
    'verify-safe': [[93, 888], [93, 910]],
    'safe-policy': [[93, 948], [93, 1000]],
    'verify-stop': [[166, 855], [229, 855]],
    'policy-1': [[97, 1062], [97, 1090]],
    'policy-2': [[263, 1062], [263, 1090]],
    'policy-3': [[180, 1062], [180, 1200], [97, 1200], [97, 1212]],
    'policy-4': [[180, 1062], [180, 1200], [263, 1200], [263, 1212]],
    'state-feedback': [[97, 1310], [97, 1336]],
    'state-telemetry': [[263, 1310], [263, 1336]],
  },
  plain: ['risk-low', 'risk-high', 'verify-safe'],
};

export const layoutFor = (width: number): Layout => (width >= 800 ? wide : width >= 540 ? medium : slim);

/** A line with rounded corners through the given points. */
export function linePath(points: Point[], radius = 6): string {
  const [first, ...rest] = points;
  let path = `M${first![0]} ${first![1]}`;
  rest.forEach((point, index) => {
    const next = rest[index + 1];
    if (!next) {
      path += `L${point[0]} ${point[1]}`;
      return;
    }
    const previous = index ? rest[index - 1]! : first!;
    const toward = (to: Point): Point => {
      const [dx, dy] = [to[0] - point[0], to[1] - point[1]];
      const length = Math.hypot(dx, dy) || 1;
      const step = Math.min(radius, length / 2);
      return [point[0] + (dx / length) * step, point[1] + (dy / length) * step];
    };
    const [a, b] = [toward(previous), toward(next)];
    path += `L${a[0]} ${a[1]}Q${point[0]} ${point[1]} ${b[0]} ${b[1]}`;
  });
  return path;
}

/** The triangle at the end of a line. */
export function arrowHead(points: Point[], size = 7): string {
  const [from, to] = points.slice(-2) as [Point, Point];
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const corner = (turn: number): string =>
    `${to[0] - size * 1.35 * Math.cos(angle) + size * 0.72 * Math.cos(angle + turn)},${
      to[1] - size * 1.35 * Math.sin(angle) + size * 0.72 * Math.sin(angle + turn)
    }`;
  return `${to[0]},${to[1]} ${corner(Math.PI / 2)} ${corner(-Math.PI / 2)}`;
}
