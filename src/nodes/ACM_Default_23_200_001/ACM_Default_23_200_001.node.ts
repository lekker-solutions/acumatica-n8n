import { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription, NodeConnectionTypes } from 'n8n-workflow';
import { generatedProperties } from './generated-properties';

export class ACM_Default_23_200_001 implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Acumatica API - Endpoint Default 23 200 001',
    name: 'acumaticaDefault23200001',
    icon: 'file:acu.png',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: 'Interact with Acumatica Endpoint Default/23.200.001',
    defaults: { name: 'Acumatica 23.200.001' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'acumaticaOAuth2Api', required: true }],
    requestDefaults: {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      baseURL: '={{$credentials.url}}',
      qs: {
        company: '={{$credentials.company}}',
      },
    },
    properties: generatedProperties,
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const credentials = await this.getCredentials('acumaticaOAuth2Api');
    const baseURL = credentials.url as string;
    const company = credentials.company as string;
    const results: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      const resource = this.getNodeParameter('resource', i) as string;
      const operation = this.getNodeParameter('operation', i) as string;

      let method = 'GET';
      if (operation === 'getList') method = 'GET';
      else if (operation === 'get') method = 'GET';
      else if (operation === 'upsert') method = 'PUT';
      else if (operation === 'create') method = 'POST';
      else if (operation === 'delete') method = 'DELETE';
      else if (operation === 'action') method = 'POST';

      // Build URL
      let url = `${baseURL}/entity/Default/23.200.001/${resource}`;

      // Get optional ID parameter - check node param first, then input item
      try {
        const id = this.getNodeParameter('id', i) as string;
        if (id) url += `/${id}`;
      } catch {
        const inputId = (items[i].json as any)._orderId;
        if (inputId) url += `/${inputId}`;
      }

      // Get optional query params
      const qs: Record<string, string> = { company };

      // For SalesOrder upsert, request OrderNbr back in response
      if (resource === 'SalesOrder' && operation === 'upsert') {
        qs['$select'] = 'OrderNbr,CustomerID,OrderType';
      }

      try {
        const select = this.getNodeParameter('$select', i) as string;
        if (select) qs['$select'] = select;
      } catch {}
      try {
        const filter = this.getNodeParameter('$filter', i) as string;
        if (filter) qs['$filter'] = filter;
      } catch {}
      try {
        const top = this.getNodeParameter('$top', i) as number;
        if (top) qs['$top'] = String(top);
      } catch {}

      // Allow filter/top/select to be passed via input item (prefixed with _)
      const inputFilter = (items[i].json as any)._filter;
      if (inputFilter) qs['$filter'] = inputFilter;

      const inputTop = (items[i].json as any)._top;
      if (inputTop) qs['$top'] = String(inputTop);

      const inputSelect = (items[i].json as any)._select;
      if (inputSelect) qs['$select'] = inputSelect;

      // Build body - for write operations always use input item data
      let body: object | undefined = undefined;
      if (['upsert', 'create', 'action'].includes(operation)) {
        body = items[i].json as object;
      }

      const options = {
        method,
        url,
        qs,
        body,
        json: true,
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
      };

      const response = await this.helpers.requestOAuth2.call(
        this,
        'acumaticaOAuth2Api',
        options,
      );

      const parsed = typeof response === 'string' ? JSON.parse(response) : response;
      const responseData = Array.isArray(parsed) ? parsed : [parsed];
      results.push(...responseData.map(item => ({ json: item })));
    }

    return [results];
  }
}
