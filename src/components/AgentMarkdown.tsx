import {
  isValidElement,
  useState,
  type ReactNode,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ArchivedSolutionAsset } from "../types";
import { tokenizeJava } from "../lib/java-highlight";
import { resolveSolutionImageUrl } from "../lib/solution-document";

type AgentMarkdownProps = {
  content: string;
  assets?: ArchivedSolutionAsset[];
};

function isSafeLinkUrl(url: string) {
  return /^(https?:|mailto:|#)/i.test(url.trim());
}

const LANGUAGE_LABELS: Record<string, string> = {
  java: "Java",
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  sql: "SQL",
  bash: "Bash",
  shell: "Shell",
  json: "JSON",
  xml: "XML",
  html: "HTML",
  css: "CSS",
  markdown: "Markdown",
};

function MarkdownCodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const child = Array.isArray(children) ? children[0] : children;
  const childProps = isValidElement<{
    className?: string;
    children?: ReactNode;
  }>(child)
    ? child.props
    : null;
  const className = childProps?.className ?? "";
  const rawCode = childProps?.children;
  const code = (
    Array.isArray(rawCode) ? rawCode.join("") : String(rawCode ?? "")
  ).replace(/\n$/, "");
  const language = /language-([\w-]+)/.exec(className)?.[1]?.toLowerCase();
  const languageLabel = language
    ? (LANGUAGE_LABELS[language] ?? language.toUpperCase())
    : "代码";
  const tokens = language === "java" ? tokenizeJava(code) : null;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="agent-code-block">
      <div className="agent-code-block-head">
        <span>{languageLabel}</span>
        <button type="button" onClick={() => void copyCode()}>
          {copied ? "已复制" : "复制代码"}
        </button>
      </div>
      <pre>
        <code className={language ? `language-${language}` : undefined}>
          {tokens
            ? tokens.map((token, index) =>
                token.type === "plain" ? (
                  token.value
                ) : (
                  <span key={index} className={`java-token-${token.type}`}>
                    {token.value}
                  </span>
                ),
              )
            : code}
        </code>
      </pre>
    </div>
  );
}

export function AgentMarkdown({
  content,
  assets = [],
}: AgentMarkdownProps) {
  const sanitizedContent = content
    .replace(/<!--\s*focuscode:[\s\S]*?-->/gi, "")
    .replace(/\[\[\s*diagram\s*:[^\]]+\]\]/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return (
    <div className="agent-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url, key) => {
          if (key === "src") {
            return resolveSolutionImageUrl(url, assets) ?? "";
          }
          return isSafeLinkUrl(url) ? url : "";
        }}
        components={{
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer" />
          ),
          img: ({ node: _node, src, alt, ...props }) => {
            if (!src) {
              return (
                <span className="agent-markdown-image-missing">
                  图示不可用：{alt || "Markdown 引用了未保存的图片"}
                </span>
              );
            }
            return (
              <span className="agent-markdown-image">
                <img
                  {...props}
                  src={src}
                  alt={alt ?? ""}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
                {alt && <small>{alt}</small>}
              </span>
            );
          },
          pre: ({ node: _node, children }) => (
            <MarkdownCodeBlock>{children}</MarkdownCodeBlock>
          ),
          table: ({ node: _node, ...props }) => (
            <div className="agent-markdown-table">
              <table {...props} />
            </div>
          ),
        }}
      >
        {sanitizedContent}
      </ReactMarkdown>
    </div>
  );
}
