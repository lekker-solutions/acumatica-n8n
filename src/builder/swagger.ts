import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { SwaggerDoc } from './types';

type Ctx = ILoadOptionsFunctions | IExecuteFunctions;

const cache = new Map<string, SwaggerDoc>();

// The REST contract base for an endpoint, e.g. https://host/Inst/entity/Default/25.200.001
export function entityApiBase(credentialsUrl: string, endpointName: string, version: string): string {
  return `${credentialsUrl.replace(/\/+$/, '')}/entity/${endpointName}/${version}`;
}

// Fetch and cache an endpoint's swagger, authenticated, from the live instance.
export async function fetchSwagger(ctx: Ctx, endpointName: string, version: string): Promise<SwaggerDoc> {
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
    throw new NodeOperationError(
      ctx.getNode(),
      `Could not fetch the Acumatica schema from ${url}: ${(error as Error).message}`,
    );
  }
}
