import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

// JSX tags are references even though the core JavaScript scope analyzer does not treat them as such.
const jsxReferences = {
  rules: {
    "mark-components": {
      meta: { schema: [] },
      create(context) {
        return {
          JSXOpeningElement(node) {
            let tag = node.name;
            const member = tag.type === "JSXMemberExpression";
            while (tag.type === "JSXMemberExpression") tag = tag.object;
            if (tag.type === "JSXIdentifier" && (member || /^[A-Z]/.test(tag.name))) {
              context.sourceCode.markVariableAsUsed(tag.name, node);
            }
          },
        };
      },
    },
  },
};

export default [
  { ignores: ["dist/**", "node_modules/**", "coverage/**"] },
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: globals.browser,
    },
    plugins: { "react-hooks": reactHooks, local: jsxReferences },
    rules: {
      "local/mark-components": "error",
      "no-unused-vars": ["warn", { args: "none", ignoreRestSiblings: true }],
      "no-unreachable": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.type='ArrayExpression'][callee.property.name='map']",
          message: "Declare a named array before calling map().",
        },
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.type='ArrayExpression'][callee.property.value='map']",
          message: "Declare a named array before calling map().",
        },
      ],
      "no-debugger": "error",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
];
