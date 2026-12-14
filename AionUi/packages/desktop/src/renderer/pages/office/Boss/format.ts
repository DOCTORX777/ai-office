/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TokenTotals } from './usageLedger';

const compact = (value: number, locale: string): string =>
  new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

/** Tokens in and out, and how much of the input came from the cache. */
export const formatTokens = ({ input, output, cached }: TokenTotals, locale: string): string => {
  const total = compact(input + output, locale);
  return cached > 0 ? `${total} (cache ${compact(cached, locale)})` : total;
};
