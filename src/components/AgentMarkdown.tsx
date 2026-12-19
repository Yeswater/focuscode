import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ArchivedSolutionAsset } from "../types";
import { resolveSolutionImageUrl } from "../lib/solution-document";

type AgentMarkdownProps = {
  content: string;
  assets?: ArchivedSolutionAsset[];
};

function isSafeLinkUrl(url: string) {
  return /^(https?:|mailto:|#)/i.test(url.trim());
}

export function AgentMarkdown({
  content,
  assets = [],
}: AgentMarkdownProps) {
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
          table: ({ node: _node, ...props }) => (
            <div className="agent-markdown-table">
              <table {...props} />
            </div>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
