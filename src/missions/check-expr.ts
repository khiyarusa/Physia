import { lookupQuantity, unitInfo } from './registry';
import type { CheckEvalResult, MissionSnapshot } from './types';

export type CheckNode =
  | { readonly kind: 'or'; readonly lhs: CheckNode; readonly rhs: CheckNode }
  | { readonly kind: 'and'; readonly lhs: CheckNode; readonly rhs: CheckNode }
  | { readonly kind: 'not'; readonly inner: CheckNode }
  | {
      readonly kind: 'cmp';
      readonly quantity: string;
      readonly op: '<=' | '>=' | '<' | '>' | '==' | '!=';
      readonly value: number;
      readonly pos: number;
    }
  | {
      readonly kind: 'range';
      readonly quantity: string;
      readonly min: number;
      readonly max: number;
      readonly pos: number;
    }
  | {
      readonly kind: 'event';
      readonly name: string;
      readonly minCount: number;
      readonly pos: number;
    }
  | {
      readonly kind: 'count';
      readonly kindName: string;
      readonly op: '<=' | '>=' | '<' | '>' | '==' | '!=';
      readonly value: number;
      readonly pos: number;
    }
  | {
      readonly kind: 'holds';
      readonly inner: CheckNode;
      readonly seconds: number;
      readonly pos: number;
    };

export type ParseResult =
  | { readonly ok: true; readonly ast: CheckNode }
  | { readonly ok: false; readonly error: string; readonly pos: number };

type TokenKind = 'num' | 'ident' | 'op' | 'punct' | 'eof';

interface Token {
  readonly kind: TokenKind;
  readonly text: string;
  readonly value?: number;
  readonly pos: number;
}

function tokenize(input: string): {
  readonly tokens: readonly Token[];
  readonly error?: { message: string; pos: number };
} {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
      const start = i;
      while (i < input.length && /[0-9]/.test(input[i]!)) i += 1;
      if (input[i] === '.') {
        i += 1;
        while (i < input.length && /[0-9]/.test(input[i]!)) i += 1;
      }
      if (input[i] === 'e' || input[i] === 'E') {
        const save = i;
        i += 1;
        if (input[i] === '+' || input[i] === '-') i += 1;
        if (/[0-9]/.test(input[i] ?? '')) {
          while (i < input.length && /[0-9]/.test(input[i]!)) i += 1;
        } else {
          i = save;
        }
      }
      const text = input.slice(start, i);
      tokens.push({ kind: 'num', text, value: Number(text), pos: start });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[A-Za-z0-9_.]/.test(input[i]!)) i += 1;
      tokens.push({ kind: 'ident', text: input.slice(start, i), pos: start });
      continue;
    }
    if (
      ch === '(' ||
      ch === ')' ||
      ch === '[' ||
      ch === ']' ||
      ch === ',' ||
      ch === ':' ||
      ch === '/'
    ) {
      tokens.push({ kind: 'punct', text: ch, pos: i });
      i += 1;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (['<=', '>=', '==', '!='].includes(two)) {
      tokens.push({ kind: 'op', text: two, pos: i });
      i += 2;
      continue;
    }
    if (ch === '<' || ch === '>') {
      tokens.push({ kind: 'op', text: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '*') {
      // unit like N*m
      tokens.push({ kind: 'punct', text: '*', pos: i });
      i += 1;
      continue;
    }
    return { tokens, error: { message: `Unexpected character '${ch}'`, pos: i } };
  }
  tokens.push({ kind: 'eof', text: '', pos: input.length });
  return { tokens };
}

class Parser {
  private idx = 0;
  constructor(private readonly tokens: readonly Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.tokens.length - 1, this.idx + offset)]!;
  }
  private next(): Token {
    const t = this.peek();
    this.idx += 1;
    return t;
  }
  private isIdent(text: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t.kind === 'ident' && t.text.toLowerCase() === text;
  }
  private fail(message: string, pos = this.peek().pos): never {
    throw new ParseError(message, pos);
  }

  parse(): CheckNode {
    const node = this.parseOr();
    if (this.peek().kind !== 'eof') {
      this.fail(`Unexpected token '${this.peek().text}'`);
    }
    return node;
  }
  private parseOr(): CheckNode {
    let left = this.parseAnd();
    while (this.isIdent('or')) {
      this.next();
      const right = this.parseAnd();
      left = { kind: 'or', lhs: left, rhs: right };
    }
    return left;
  }
  private parseAnd(): CheckNode {
    let left = this.parseNot();
    while (this.isIdent('and')) {
      this.next();
      const right = this.parseNot();
      left = { kind: 'and', lhs: left, rhs: right };
    }
    return left;
  }
  private parseNot(): CheckNode {
    if (this.isIdent('not')) {
      this.next();
      return { kind: 'not', inner: this.parseNot() };
    }
    return this.parseAtom();
  }
  private expectPunct(text: string): Token {
    const t = this.peek();
    if (t.kind !== 'punct' || t.text !== text) this.fail(`Expected '${text}'`);
    return this.next();
  }
  private parseAtom(): CheckNode {
    const t = this.peek();
    if (t.kind === 'punct' && t.text === '(') {
      this.next();
      const inner = this.parseOr();
      this.expectPunct(')');
      return inner;
    }
    if (t.kind === 'ident' && t.text === 'event') {
      this.next();
      this.expectPunct(':');
      const nameTok = this.next();
      if (nameTok.kind !== 'ident') this.fail('Expected event name');
      let minCount = 1;
      if (this.isIdent('count')) {
        this.next();
        const opTok = this.next();
        if (opTok.kind !== 'op' || opTok.text !== '>=') {
          this.fail("Only 'count >= integer' is supported for events");
        }
        const intTok = this.next();
        if (intTok.kind !== 'num' || !Number.isInteger(intTok.value)) {
          this.fail('Expected integer event count');
        }
        minCount = intTok.value as number;
        return { kind: 'event', name: nameTok.text, minCount, pos: t.pos };
      }
      return { kind: 'event', name: nameTok.text, minCount, pos: t.pos };
    }
    if (t.kind === 'ident' && t.text === 'count') {
      this.next();
      this.expectPunct('(');
      const kindTok = this.next();
      if (kindTok.kind !== 'ident') this.fail('Expected component kind');
      this.expectPunct(')');
      const opTok = this.next();
      if (opTok.kind !== 'op') this.fail('Expected comparison operator after count');
      const intTok = this.next();
      if (intTok.kind !== 'num' || !Number.isInteger(intTok.value)) {
        this.fail('Expected integer count');
      }
      return {
        kind: 'count',
        kindName: kindTok.text,
        op: opTok.text as '<=' | '>=' | '<' | '>' | '==' | '!=',
        value: intTok.value as number,
        pos: t.pos,
      };
    }
    if (t.kind === 'ident' && t.text === 'holds') {
      this.next();
      this.expectPunct('(');
      const inner = this.parseOr();
      this.expectPunct(',');
      const numTok = this.next();
      if (numTok.kind !== 'num') this.fail('Expected hold duration number');
      const unitTok = this.next();
      if (unitTok.kind !== 'ident') this.fail('Expected hold duration unit (s or ms)');
      const info = unitInfo(unitTok.text);
      if (!info || info.dim !== 'time') this.fail(`Unknown duration unit '${unitTok.text}'`);
      const seconds = (numTok.value as number) * info.factor;
      this.expectPunct(')');
      return { kind: 'holds', inner, seconds, pos: t.pos };
    }
    if (t.kind === 'ident') {
      const quantityTok = this.next();
      const quantity = quantityTok.text;
      if (!lookupQuantity(quantity)) {
        this.fail(`Unknown quantity '${quantity}'`, quantityTok.pos);
      }
      const spec = lookupQuantity(quantity)!;
      if (this.isIdent('in')) {
        this.next();
        this.expectPunct('[');
        const a = this.next();
        if (a.kind !== 'num') this.fail('Expected range minimum');
        const u1 = this.tryUnit();
        this.expectPunct(',');
        const b = this.next();
        if (b.kind !== 'num') this.fail('Expected range maximum');
        const u2 = this.tryUnit();
        this.expectPunct(']');
        const u3 = this.tryUnit();
        const specInfo = unitInfo(spec.unit);
        if (!specInfo) this.fail(`Registry unit '${spec.unit}' has no dimension`, quantityTok.pos);
        const conv = (value: number, unit: string | null, pos: number): number => {
          if (!unit) return value;
          const info = unitInfo(unit);
          if (!info || info.dim !== specInfo.dim) {
            this.fail(`Unit '${unit}' does not match '${spec.unit}' for '${quantity}'`, pos);
          }
          return (value * info.factor) / specInfo.factor;
        };
        return {
          kind: 'range',
          quantity,
          min: conv(a.value as number, u1, a.pos),
          max: conv(b.value as number, u2 ?? u3, b.pos),
          pos: quantityTok.pos,
        };
      }
      const opTok = this.next();
      if (opTok.kind !== 'op') this.fail(`Expected comparison operator after '${quantity}'`);
      const numTok = this.next();
      if (numTok.kind !== 'num') this.fail('Expected numeric comparison value');
      const unitTok = this.tryUnit();
      const specInfo = unitInfo(spec.unit);
      if (!specInfo) this.fail(`Registry unit '${spec.unit}' has no dimension`, quantityTok.pos);
      let value = numTok.value as number;
      if (unitTok) {
        const info = unitInfo(unitTok);
        if (!info || info.dim !== specInfo.dim) {
          this.fail(
            `Unit '${unitTok}' does not match '${spec.unit}' for '${quantity}'`,
            numTok.pos,
          );
        }
        value = (value * info.factor) / specInfo.factor;
      }
      return {
        kind: 'cmp',
        quantity,
        op: opTok.text as '<=' | '>=' | '<' | '>' | '==' | '!=',
        value,
        pos: quantityTok.pos,
      };
    }
    this.fail(`Unexpected token '${t.text || 'end of expression'}'`);
  }
  private tryUnit(): string | null {
    const t = this.peek();
    if (
      t.kind === 'ident' &&
      !['and', 'or', 'not', 'in', 'count', 'event', 'holds'].includes(t.text.toLowerCase())
    ) {
      this.next();
      // allow N*m, m/s, kg/m3 style compound units
      let unit = t.text;
      while (
        this.peek().kind === 'punct' &&
        (this.peek().text === '*' || this.peek().text === '/')
      ) {
        const save = this.idx;
        const sep = this.next().text;
        const rhs = this.peek();
        if (rhs.kind === 'ident') {
          this.next();
          const combined = `${unit}${sep}${rhs.text}`;
          if (unitInfo(combined)) {
            unit = combined;
            continue;
          }
        }
        this.idx = save;
        break;
      }
      return unit;
    }
    return null;
  }
}

class ParseError extends Error {
  constructor(
    message: string,
    readonly pos: number,
  ) {
    super(message);
  }
}

export function parseCheckExpr(source: string): ParseResult {
  const trimmed = source.trim();
  if (!trimmed) return { ok: false, error: 'Empty expression', pos: 0 };
  const lexed = tokenize(trimmed);
  if (lexed.error) return { ok: false, error: lexed.error.message, pos: lexed.error.pos };
  try {
    const parser = new Parser(lexed.tokens);
    return { ok: true, ast: parser.parse() };
  } catch (error) {
    if (error instanceof ParseError) return { ok: false, error: error.message, pos: error.pos };
    return { ok: false, error: error instanceof Error ? error.message : 'Parse error', pos: 0 };
  }
}

export function collectQuantities(ast: CheckNode, out = new Set<string>()): Set<string> {
  switch (ast.kind) {
    case 'or':
    case 'and':
      collectQuantities(ast.lhs, out);
      collectQuantities(ast.rhs, out);
      break;
    case 'not':
      collectQuantities(ast.inner, out);
      break;
    case 'holds':
      collectQuantities(ast.inner, out);
      break;
    case 'cmp':
    case 'range':
      out.add(ast.quantity);
      break;
    case 'count':
    case 'event':
      break;
  }
  return out;
}

/**
 * Stateful evaluator for holds() sustain timers. Timers use simulation time, so
 * pausing the simulation freezes them; rewind resets them.
 */
export class CheckRuntime {
  private readonly holdStart = new Map<CheckNode, { startTime: number; lastTime: number }>();
  private readonly holdTrue = new Map<CheckNode, boolean>();

  reset(): void {
    this.holdStart.clear();
    this.holdTrue.clear();
  }

  evaluate(ast: CheckNode, snapshot: MissionSnapshot): CheckEvalResult {
    const missing = new Set<string>();
    const errors: string[] = [];
    const ok = this.evalNode(ast, snapshot, missing, errors, true);
    return { ok, missing: [...missing], errors };
  }

  private evalNode(
    node: CheckNode,
    snap: MissionSnapshot,
    missing: Set<string>,
    errors: string[],
    root: boolean,
  ): boolean {
    switch (node.kind) {
      case 'or':
        return (
          this.evalNode(node.lhs, snap, missing, errors, root) ||
          this.evalNode(node.rhs, snap, missing, errors, root)
        );
      case 'and':
        return (
          this.evalNode(node.lhs, snap, missing, errors, root) &&
          this.evalNode(node.rhs, snap, missing, errors, root)
        );
      case 'not':
        return !this.evalNode(node.inner, snap, missing, errors, root);
      case 'cmp': {
        const v = snap.quantities[node.quantity];
        if (v === undefined || !Number.isFinite(v)) {
          missing.add(node.quantity);
          return false;
        }
        switch (node.op) {
          case '<':
            return v < node.value;
          case '<=':
            return v <= node.value;
          case '>':
            return v > node.value;
          case '>=':
            return v >= node.value;
          case '==':
            return Math.abs(v - node.value) <= 1e-9 * Math.max(1, Math.abs(node.value));
          case '!=':
            return Math.abs(v - node.value) > 1e-9 * Math.max(1, Math.abs(node.value));
        }
        return false;
      }
      case 'range': {
        const v = snap.quantities[node.quantity];
        if (v === undefined || !Number.isFinite(v)) {
          missing.add(node.quantity);
          return false;
        }
        return v >= node.min && v <= node.max;
      }
      case 'event': {
        const count = snap.events[node.name] ?? 0;
        return count >= node.minCount;
      }
      case 'count': {
        const count = snap.counts[node.kindName];
        if (count === undefined) {
          missing.add(`count.${node.kindName}`);
          return false;
        }
        switch (node.op) {
          case '<':
            return count < node.value;
          case '<=':
            return count <= node.value;
          case '>':
            return count > node.value;
          case '>=':
            return count >= node.value;
          case '==':
            return count === node.value;
          case '!=':
            return count !== node.value;
        }
        return false;
      }
      case 'holds': {
        const innerTrue = this.evalNode(node.inner, snap, missing, errors, false);
        const entry = this.holdStart.get(node);
        if (!innerTrue) {
          this.holdStart.delete(node);
          this.holdTrue.set(node, false);
          return false;
        }
        if (!entry || snap.simTime < entry.lastTime) {
          this.holdStart.set(node, { startTime: snap.simTime, lastTime: snap.simTime });
          this.holdTrue.set(node, true);
          return node.seconds <= 0;
        }
        entry.lastTime = snap.simTime;
        const elapsed = snap.simTime - entry.startTime;
        return elapsed >= node.seconds - 1e-9;
      }
    }
  }

  holdProgress(
    ast: CheckNode,
    snapshot: MissionSnapshot,
  ): {
    readonly ok: boolean;
    readonly missing: readonly string[];
    readonly errors: readonly string[];
  } {
    const r = this.evaluate(ast, snapshot);
    return { ok: r.ok, missing: r.missing, errors: r.errors };
  }
}
