// Minimal local interfaces for the swagger subset we read. Replaces the
// transitive `openapi-types` import so the package has zero runtime deps.

export interface SchemaNode {
  $ref?: string;
  allOf?: SchemaNode[];
  type?: string;
  format?: string;
  nullable?: boolean;
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  required?: string[];
}

export interface ParameterNode {
  name: string;
  in: string;
  description?: string;
  required?: boolean;
  schema?: SchemaNode;
}

export interface OperationNode {
  operationId?: string;
  parameters?: Array<{ $ref?: string } & Partial<ParameterNode>>;
  requestBody?: unknown;
  responses?: unknown;
}

export type PathItem = Record<string, OperationNode>;

export interface SwaggerDoc {
  paths: Record<string, PathItem>;
  components: {
    schemas: Record<string, SchemaNode>;
    parameters?: Record<string, ParameterNode>;
  };
}
