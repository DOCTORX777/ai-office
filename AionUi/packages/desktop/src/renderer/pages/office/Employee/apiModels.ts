/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Employees that run on a model reached by API key (DeepSeek, OpenRouter and so on). They use the app's
 * built-in agent; the providers and keys are the ones registered in the app's model settings.
 */

import type { IProvider, TProviderWithModel } from '@/common/config/storage';

export const API_BACKEND = 'aionrs';

const SEPARATOR = '::';

/** One value that names a provider and one of its models. */
export const encodeApiModel = (providerId: string, model: string): string => `${providerId}${SEPARATOR}${model}`;

/** The provider and model behind a stored value, or undefined when it was removed or never chosen. */
export const resolveApiModel = (providers: readonly IProvider[], value: string): TProviderWithModel | undefined => {
  const at = value.indexOf(SEPARATOR);
  if (at === -1) return undefined;
  const provider = providers.find((item) => item.id === value.slice(0, at));
  const model = value.slice(at + SEPARATOR.length);
  if (!provider || !provider.models.includes(model) || provider.model_enabled?.[model] === false) return undefined;
  const { models: _models, ...rest } = provider;
  return { ...rest, use_model: model };
};

/** Model name to show, without the provider id. */
export const modelLabel = (value: string): string =>
  value.slice(value.indexOf(SEPARATOR) + (value.includes(SEPARATOR) ? 2 : 1));
