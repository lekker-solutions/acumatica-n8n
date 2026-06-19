import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { SwaggerDoc } from './types';

type Ctx = ILoadOptionsFunctions | IExecuteFunctions;
export type SwaggerFallback = () => SwaggerDoc;

const cache = new Map<string, SwaggerDoc>();

// The REST contract base for an endpoint, e.g. https://host/Inst/entity/Default/25.200.001
export function entityApiBase(credentialsUrl: string, endpointName: string, version: string): string {
  return `${credentialsUrl.replace(/\/+$/, '')}/entity/${endpointName}/${version}`;
}

// Fetch and cache the swagger for an endpoint, fetched authenticated from the live
// instance at design/run time. Falls back to a bundled doc when the fetch fails.
export async function fetchSwagger(
  ctx: Ctx,
  endpointName: string,
  version: string,
  fallback?: SwaggerFallback,
): Promise<SwaggerDoc> {
  const credentials = await ctx.getCredentials('acumaticaOAuth2Api');
  const url = `${entityApiBase(String(credentials.url), endpointName, version)}/swagger.json`;

  const cached = cache.get(url);
  if (cached) return cached;

  try {
    const doc = (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'acumaticaOAuth2Api', {
      method: 'GET',
      url,
      json: true,
    })) as SwaggerDoc;
    cache.set(url, doc);
    return doc;
  } catch (error) {
    if (fallback) {
      const doc = fallback();
      cache.set(url, doc);
      return doc;
    }
    throw new NodeOperationError(
      ctx.getNode(),
      `Could not fetch the Acumatica schema from ${url}: ${(error as Error).message}`,
    );
  }
}
