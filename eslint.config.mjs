import tseslint from 'typescript-eslint';
import { n8nCommunityNodesPlugin } from '@n8n/eslint-plugin-community-nodes';

// n8n's community-node verification ruleset. TS sources get the standard parser; package.json
// is parsed with the same parser (extraFileExtensions) so the package-level rules can read it.
export default tseslint.config(
  { ignores: ['dist/**'] },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    extends: [n8nCommunityNodesPlugin.configs.recommended],
  },
  {
    files: ['package.json'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { extraFileExtensions: ['.json'] },
    },
    extends: [n8nCommunityNodesPlugin.configs.recommended],
  },
  {
    // The node classes build their `description` (and its icon) via the shared
    // makeDescription() factory rather than an inline object literal, so icon-validation
    // (which only inspects a literal description) cannot see it. The icon ships via gulp
    // and renders at runtime from description.icon.
    files: ['**/*.node.ts'],
    rules: { '@n8n/community-nodes/icon-validation': 'off' },
  },
);
