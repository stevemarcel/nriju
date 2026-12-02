import { createRequire } from "node:module";

// * Resolve the existing frontend lint plugin from the client package.
const require = createRequire(new URL("../client/package.json", import.meta.url));
const reactHooks = require("eslint-plugin-react-hooks");

// * Shared structural checks for all first-party JavaScript and JSX.
const controllerDocumentation = {
  meta: { schema: [] },
  create(context) {
    return {
      Program(program) {
        const exports = program.body.filter((node) => node.type.startsWith("Export"));
        const group = exports[0];
        if (
          exports.length !== 1 ||
          group.type !== "ExportNamedDeclaration" ||
          group.declaration ||
          group.source ||
          !group.specifiers.length ||
          program.body.at(-1) !== group
        ) {
          context.report({
            node: group || program,
            message: "Controllers must end with one local named export block.",
          });
          return;
        }

        const declarations = new Map();
        for (const node of program.body) {
          if (node.type === "FunctionDeclaration" && node.id) declarations.set(node.id.name, node);
          if (node.type === "VariableDeclaration") {
            for (const declaration of node.declarations) {
              if (declaration.id.type === "Identifier") declarations.set(declaration.id.name, node);
            }
          }
        }

        // ! Structural checks cannot establish whether route/access prose is semantically correct.
        const tags = ["DESCRIPTION", "ROUTE", "ACCESS"];
        for (const specifier of group.specifiers) {
          const declaration = declarations.get(specifier.local.name);
          const comments = declaration
            ? context.sourceCode.getCommentsBefore(declaration).slice(-tags.length)
            : [];
          const valid =
            comments.length === tags.length &&
            comments.every(
              (comment, index) =>
                comment.type === "Line" &&
                new RegExp(`^\\s*@${tags[index]}\\s+\\S`).test(comment.value) &&
                comment.loc.end.line === declaration.loc.start.line - tags.length + index,
            );
          if (!valid) {
            context.report({
              node: declaration || specifier,
              message:
                "Add consecutive @DESCRIPTION, @ROUTE and @ACCESS comments above the handler.",
            });
          }
        }
      },
    };
  },
};

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/vendor/**",
      "**/uploads/**",
      "**/coverage/**",
    ],
  },
  {
    files: ["**/*.{js,jsx,mjs,cjs}"],
    languageOptions: {
      ecmaVersion: "latest",
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      "no-debugger": "error",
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
    },
  },
  {
    files: ["client/src/**/*.{js,jsx}"],
    // ! Match client lint so existing hook-rule directives remain valid in this pass.
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    files: ["Backend/controllers/*.js"],
    plugins: { cleanup: { rules: { "controller-documentation": controllerDocumentation } } },
    rules: { "cleanup/controller-documentation": "error" },
  },
];
