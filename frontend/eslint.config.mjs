// Pattern: flat config with withVueTs, as in the package README
// Source: https://github.com/vuejs/eslint-config-typescript#recommended
// Ignores follow https://eslint.org/docs/latest/use/configure/ignore#ignoring-files
import pluginVue from "eslint-plugin-vue";
import { globalIgnores } from "eslint/config";
import { withVueTs, vueTsConfigs } from "@vue/eslint-config-typescript";

export default withVueTs(
  globalIgnores([
    "dist",
    "coverage",
    "playwright-report",
    "test-results",
    "src/api/schema.d.ts",
  ]),
  // Formatting is left to Prettier, so no stylistic rules are enabled here.
  pluginVue.configs["flat/recommended"],
  vueTsConfigs.recommended,
  {
    // These template rules only dictate layout and overlap with Prettier, which
    // formats the templates (e.g. it self-closes void elements and wraps attributes).
    name: "jausi/prettier-owns-template-layout",
    rules: {
      "vue/max-attributes-per-line": "off",
      "vue/singleline-html-element-content-newline": "off",
      "vue/multiline-html-element-content-newline": "off",
      "vue/html-self-closing": "off",
      "vue/html-indent": "off",
      "vue/html-closing-bracket-newline": "off",
    },
  },
  {
    // Test harnesses may define local mount wrappers and stub components.
    // Keep the one-component rule for all production files.
    name: "jausi/test-component-fixtures",
    files: ["**/*.test.ts"],
    rules: { "vue/one-component-per-file": "off" },
  },
);
