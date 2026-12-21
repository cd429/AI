import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
      // Client pages hydrate from localStorage/sessionStorage and fetch in effects by design (no data library);
      // see docs/DECISIONS.md D-019. The React Compiler is not enabled, so this advisory rule is off.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  { ignores: [".next/**", "node_modules/**", "public/vendor/**", "next-env.d.ts", "coverage/**", "test-results/**"] },
];
export default config;
