import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Real private models from prisma/schema.prisma and privacy.md (PRD 8.3/9.3).
const privateModels = ["Member", "User", "Session", "EmailVerificationCode", "PasswordResetToken", "OAuthIdentity", "MemberSignupAttempt", "CheckIn", "LedgerEntry", "Payment", "PaymentAttempt", "MembershipChange", "QuestionLog", "PrivateAccessLog", "WrongAnswerReport", "Handoff"];
const modelPattern = new RegExp("\\b(" + privateModels.join("|") + ")\\b");
const delegates = new Set(privateModels.map(name => name[0].toLowerCase() + name.slice(1)));
const dbImports = ["@prisma/client", "@prisma/client/**", "**/server/db", "**/server/db/**", "**/generated/prisma", "**/generated/prisma/**"];
const privateImports = ["**/server/private", "**/server/private/**", "**/private", "**/private/**"];
const propertyName = node => node?.type === "Identifier" ? node.name : node?.value;

const clufit = { rules: {
  "no-private-models": {
    meta: { type: "problem", schema: [], messages: { private: "Private models cannot appear in retrieval code (PRD 9.3)." } },
    create(context) {
      return {
        Program(node) {
          if (modelPattern.test(context.sourceCode.getText())) context.report({node, messageId:"private"});
        },
        Identifier(node) {
          if (delegates.has(node.name)) context.report({node, messageId:"private"});
        },
        MemberExpression(node) {
          if (node.computed && delegates.has(node.property.value)) context.report({node, messageId:"private"});
        },
      };
    },
  },
  "no-card-chunk-writes": {
    meta: { type: "problem", schema: [], messages: { write: "Use bound raw queries for CardChunk writes (PRD 8.3)." } },
    create(context) {
      return { CallExpression(node) {
        const call=node.callee;
        if (call.type === "MemberExpression" && ["create","update"].includes(propertyName(call.property)) &&
            call.object.type === "MemberExpression" && propertyName(call.object.property) === "cardChunk") {
          context.report({node,messageId:"write"});
        }
      } };
    },
  },
  "no-dynamic-private-imports": {
    meta: {type:"problem",schema:[],messages:{private:"Retrieval cannot import private readers (PRD 8.3)."}},
    create(context) {
      const check=(node,source)=>{
        if(typeof source === "string" && /(?:^|\/)private(?:$|\/)/.test(source)) context.report({node,messageId:"private"});
      };
      return {
        ImportExpression(node) {check(node,node.source.value);},
        CallExpression(node) {if(node.callee.type === "Identifier" && node.callee.name === "require") check(node,node.arguments[0]?.value);},
      };
    },
  },
  "no-dynamic-database-imports": {
    meta: { type: "problem", schema: [], messages: { database: "Database modules belong only in src/server (PRD 8.3)." } },
    create(context) {
      const check=(node,source) => {
        if (typeof source === "string" && /(?:^@prisma\/client(?:$|\/)|(?:^|\/)server\/db(?:$|\/)|(?:^|\/)generated\/prisma(?:$|\/))/.test(source)) context.report({node,messageId:"database"});
      };
      return {
        ImportExpression(node) { check(node,node.source.value); },
        CallExpression(node) { if(node.callee.type === "Identifier" && node.callee.name === "require") check(node,node.arguments[0]?.value); },
      };
    },
  },
} };

const eslintConfig = [
  ...nextVitals, ...nextTs,
  { ignores: ["src/generated/**"] },
  { files:["src/**/*.{js,jsx,ts,tsx,mjs}"], plugins:{clufit}, rules:{"clufit/no-card-chunk-writes":"error"} },
  {
    files:["src/**/*.{js,jsx,ts,tsx,mjs}"], ignores:["src/server/**", "src/generated/**"],
    rules:{
      "no-restricted-imports":["error",{patterns:[{group:dbImports,message:"Database modules belong only in src/server (PRD 8.3)."},{group:["*"],importNames:privateModels,message:"Private model imports belong only in src/server (PRD 8.3)."}]}],
      "clufit/no-dynamic-database-imports":"error",
    },
  },
  {
    files:["src/server/retrieval/**/*.{js,ts,mjs}"],
    rules:{
      "no-restricted-imports":["error",{patterns:[{group:privateImports,message:"Retrieval cannot import private readers (PRD 8.3)."}]}],
      "clufit/no-private-models":"error",
      "clufit/no-dynamic-private-imports":"error",
    },
  },
];

export default eslintConfig;
