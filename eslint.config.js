// @ts-check
import js from "@eslint/js";
import functional from "eslint-plugin-functional";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/**
 * House style: declarative, functional, immutable. Correctness rules are errors; `npm run lint` runs with
 * --max-warnings 0, so the functional rules (warnings) are enforced too.
 */
export default tseslint.config(
  { ignores: ["node_modules/", "dist/", "dev-dist/", "docs/", ".superpowers/", "public/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { functional, "react-hooks": reactHooks },
    rules: {
      eqeqeq: ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",
      "no-param-reassign": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",

      "functional/no-let": "warn",
      "functional/immutable-data": ["warn", { ignoreImmediateMutation: true, ignoreAccessorPattern: ["**.current"] }],
      "functional/no-classes": "warn",
      "functional/no-this-expressions": "warn",
      "functional/no-loop-statements": "warn",
      "functional/prefer-readonly-type": "off",
      "no-restricted-syntax": [
        "warn",
        { selector: "ForInStatement", message: "Prefer Object.entries/keys with map, filter and reduce." },
        { selector: "SwitchStatement", message: "Prefer a lookup table or a chain of expressions." },
      ],
      "no-nested-ternary": "warn",
      "no-else-return": "warn",
      "max-depth": ["warn", 3],
      "max-params": ["warn", 4],
    },
  },
  {
    files: ["**/*.test.{ts,tsx}", "worker/test/**/*.ts"],
    rules: {
      "functional/no-let": "off",
      "functional/immutable-data": "off",
      "functional/no-loop-statements": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "max-params": "off",
    },
  },
  prettier,
);
