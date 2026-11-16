import { StreamLanguage } from "@codemirror/language";
import { simpleMode } from "@codemirror/legacy-modes/mode/simple-mode";
import type { Extension } from "@codemirror/state";
import { linter, lintGutter, type Diagnostic } from "@codemirror/lint";

const makefileParser = simpleMode({
  start: [
    { regex: /#.*/, token: "comment" },
    {
      regex: /\.(PHONY|SUFFIXES|DEFAULT|PRECIOUS|INTERMEDIATE|SECONDARY|DELETE_ON_ERROR|IGNORE|LOW_RESOLUTION_TIME|SILENT|EXPORT_ALL_VARIABLES|NOTPARALLEL|ONESHELL|POSIX)\b/,
      token: "keyword",
    },
    {
      regex: /\b(include|sinclude|define|endef|undefine|export|unexport|override|private|vpath)\b/,
      token: "keyword",
    },
    {
      regex: /\b(ifeq|ifneq|ifdef|ifndef|else|endif)\b/,
      token: "keyword",
    },
    // recipe lines (tab-indented)
    { regex: /\t.*/, token: "meta" },
    // variable assignment
    {
      regex: /^([A-Za-z_][\w.]*)(\s*[+:?]?=)/,
      token: ["variableName", "operator"],
    },
    // target / rule
    {
      regex: /^([^\s:#=][^:#=]*?)(::?)/,
      token: ["def", "operator"],
    },
    { regex: /\$\([^)]*\)/, token: "variableName.special" },
    { regex: /\$\{[^}]*\}/, token: "variableName.special" },
    { regex: /\$[@%<?^+*]/, token: "variableName.special" },
    { regex: /"(?:[^\\"]|\\.)*"/, token: "string" },
    { regex: /'(?:[^\\']|\\.)*'/, token: "string" },
    { regex: /[[\](){}]/, token: "bracket" },
  ],
  languageData: {
    commentTokens: { line: "#" },
  },
});

export function makefileLanguage(): Extension {
  return StreamLanguage.define(makefileParser as never);
}

const COND_OPEN = /^(ifeq|ifneq|ifdef|ifndef)\b/;
const COND_ELSE = /^else\b/;
const COND_END = /^endif\b/;
/** 目标行：非 recipe、含冒号且不是单纯赋值 */
const TARGET_LINE = /^[^#=\t][^:=]*:+(?!=)/;

export function makefileLinter() {
  return linter((view) => {
    const diags: Diagnostic[] = [];
    try {
      let inRecipe = false;
      const condStack: number[] = [];

      for (let i = 1; i <= view.state.doc.lines; i++) {
        const line = view.state.doc.line(i);
        const raw = line.text;
        const trimmed = raw.trim();

        if (!trimmed || trimmed.startsWith("#")) {
          continue;
        }

        // 条件配对
        if (COND_OPEN.test(trimmed)) {
          condStack.push(i);
          inRecipe = false;
        } else if (COND_ELSE.test(trimmed)) {
          if (condStack.length === 0) {
            diags.push({
              from: line.from,
              to: line.to,
              severity: "error",
              message: "多余的 else（缺少匹配的 if*）",
            });
          }
          inRecipe = false;
        } else if (COND_END.test(trimmed)) {
          if (condStack.length === 0) {
            diags.push({
              from: line.from,
              to: line.to,
              severity: "error",
              message: "多余的 endif（缺少匹配的 if*）",
            });
          } else {
            condStack.pop();
          }
          inRecipe = false;
        } else if (TARGET_LINE.test(trimmed) && !/^\t/.test(raw)) {
          inRecipe = true;
        } else if (inRecipe) {
          // 配方行：允许空行与注释已在上面 continue
          if (/^[ ]+/.test(raw) && !/^\t/.test(raw)) {
            diags.push({
              from: line.from,
              to: Math.min(line.from + raw.search(/\S|$/), line.to),
              severity: "error",
              message: "配方行须以 Tab 缩进，不能使用空格",
            });
          } else if (!/^\t/.test(raw) && !/^[A-Za-z_][\w.]*\s*[+:?]?=/.test(trimmed)) {
            // 非 tab、也非变量赋值 → 离开 recipe 区（可能是新目标/指令）
            if (TARGET_LINE.test(trimmed) || COND_OPEN.test(trimmed) || /^(include|export|unexport|override|define|endef|vpath)\b/.test(trimmed)) {
              inRecipe = TARGET_LINE.test(trimmed);
            } else if (!trimmed.startsWith("#")) {
              // 仍像续写 recipe 却没用 tab
              if (/^\s+/.test(raw)) {
                diags.push({
                  from: line.from,
                  to: line.to,
                  severity: "error",
                  message: "配方行须以 Tab 缩进，不能使用空格",
                });
              } else {
                inRecipe = false;
              }
            }
          }
        }

        // 同行未闭合 $(
        const open = (raw.match(/\$\(/g) || []).length;
        const close = (raw.match(/\)/g) || []).length;
        // 粗略：仅当本行有 $( 且 ) 更少时告警（忽略字符串中的复杂情况）
        if (open > 0 && open > close) {
          diags.push({
            from: line.from,
            to: line.to,
            severity: "warning",
            message: "可能未闭合的 $( … )",
          });
        }
      }

      for (const lineNo of condStack) {
        const line = view.state.doc.line(lineNo);
        diags.push({
          from: line.from,
          to: line.to,
          severity: "error",
          message: "条件指令未闭合（缺少 endif）",
        });
      }
    } catch {
      /* 扫描失败不拖垮编辑器 */
    }
    return diags;
  });
}

export function makefileExtensions(): Extension[] {
  return [makefileLanguage(), makefileLinter(), lintGutter()];
}
