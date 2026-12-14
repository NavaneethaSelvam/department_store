/**
 * Decimal-safe monetary utilities operating in integer paise (1/100th of currency unit)
 * to avoid IEEE-754 floating-point precision errors in POS financial calculations.
 */

export function toPaise(amount: number | string): number {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) {
      throw new Error('Invalid monetary amount');
    }
    return toPaise(amount.toFixed(6));
  }
  const trimmed = amount.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid monetary string: ${amount}`);
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const padded = `${fracPart}000`.slice(0, 3);
  const twoDigits = Number(padded.slice(0, 2));
  const thirdDigit = Number(padded[2]);
  let paise = Number(wholePart) * 100 + twoDigits;
  if (thirdDigit >= 5) {
    paise += 1;
  }
  return negative ? -paise : paise;
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatMoney(paise: number): string {
  const rounded = Math.round(paise);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

/**
 * Multiplies a paise amount by a rational ratio (numerator / denominator)
 * using BigInt arithmetic with half-up rounding to nearest paise.
 */
export function scalePaise(paise: number, numerator: number, denominator: number): number {
  if (denominator === 0) throw new Error('Division by zero in scalePaise');
  const numScaled = BigInt(Math.round(paise)) * BigInt(Math.round(numerator * 10000));
  const denScaled = BigInt(Math.round(denominator * 10000));
  const negative = (numScaled < 0n) !== (denScaled < 0n);
  const absNum = numScaled < 0n ? -numScaled : numScaled;
  const absDen = denScaled < 0n ? -denScaled : denScaled;
  const quotient = absNum / absDen;
  const remainder = absNum % absDen;
  const rounded = remainder * 2n >= absDen ? quotient + 1n : quotient;
  const result = Number(rounded);
  return negative ? -result : result;
}

/**
 * Computes line total in paise from unit price (in paise) and quantity (up to 3 decimal places).
 */
export function multiplyPriceByQty(unitPricePaise: number, quantity: number): number {
  const qtyMilli = Math.round(quantity * 1000);
  const raw = BigInt(Math.round(unitPricePaise)) * BigInt(qtyMilli);
  const quotient = raw / 1000n;
  const remainder = raw % 1000n;
  const rounded = (remainder < 0n ? -remainder : remainder) * 2n >= 1000n
    ? quotient + (raw < 0n ? -1n : 1n)
    : quotient;
  return Number(rounded);
}

/**
 * Rounds paise to the nearest whole rupee (multiple of 100 paise) using standard half-up rounding.
 */
export function roundPaiseToRupee(paise: number): { grandTotalPaise: number; roundOffPaise: number } {
  const wholeRupees = Math.floor((paise + 50) / 100) * 100;
  return {
    grandTotalPaise: wholeRupees,
    roundOffPaise: wholeRupees - paise,
  };
}

/**
 * Normalizes TypeORM raw PostgreSQL query return values across SELECT / INSERT / UPDATE RETURNING.
 * TypeORM returns `[rows, affectedCount]` for UPDATE/DELETE RETURNING vs `rows` for SELECT/INSERT.
 */
export function extractFirstRow<T = Record<string, any>>(result: unknown): T | null {
  if (!Array.isArray(result) || result.length === 0) return null;
  const first = result[0];
  if (Array.isArray(first)) {
    return (first[0] as T) ?? null;
  }
  return first as T;
}

/**
 * Normalizes legacy `<productId>` / `<productId>__<variantId>` and canonical `PRODUCT:<id>` / `VARIANT:<id>` keys
 * into the canonical `inventory_stock.sellable_key` format.
 */
export function resolveCanonicalSellableKey(
  rawKey: string,
  productId?: string | null,
  variantId?: string | null,
): string {
  const key = rawKey.trim();
  if (key.startsWith('VARIANT:') || key.startsWith('PRODUCT:')) {
    return key;
  }
  if (key.includes('__')) {
    const [, vId] = key.split('__');
    if (vId) return `VARIANT:${vId}`;
  }
  if (variantId) return `VARIANT:${variantId}`;
  if (key.startsWith('VAR-')) return `VARIANT:${key}`;
  if (productId) return `PRODUCT:${productId}`;
  return `PRODUCT:${key}`;
}
