import { buildProblemStatement } from "../lib/problem-statement";
import type { Topic } from "../types";

export function ProblemStatement({ topic }: { topic: Topic }) {
  const model = buildProblemStatement(topic);
  const collapsibleSignatures = model.signatures.length > 2;

  return (
    <section className="problem-card" aria-label="题目描述">
      <header className="problem-card-head">
        <div>
          <span className="problem-card-kicker">题目描述</span>
          <h2>{topic.title}</h2>
        </div>
        {topic.questionNumber && (
          <span className="problem-card-number">#{topic.questionNumber}</span>
        )}
      </header>

      <p className="problem-card-prompt">{model.prompt}</p>

      <dl className="problem-io">
        <div>
          <dt>输入</dt>
          <dd>{model.input}</dd>
        </div>
        <div>
          <dt>输出</dt>
          <dd>{model.output}</dd>
        </div>
      </dl>

      {model.signatures.length > 0 &&
        (collapsibleSignatures ? (
          <details className="problem-signature is-collapsible">
            <summary>Java 签名 · {model.signatures.length} 个方法</summary>
            <pre>{model.signatures.join("\n")}</pre>
          </details>
        ) : (
          <div className="problem-signature">
            <span>Java 签名</span>
            <pre>{model.signatures.join("\n")}</pre>
          </div>
        ))}

      {model.examples.length > 0 && (
        <div className="problem-examples">
          <span className="problem-examples-label">示例</span>
          {model.examples.map((example, index) => (
            <article
              className="problem-example"
              key={`${example.label}-${index}`}
            >
              <strong>{example.label}</strong>
              <dl>
                <div>
                  <dt>输入</dt>
                  <dd>
                    <code>{example.input}</code>
                  </dd>
                </div>
                <div>
                  <dt>输出</dt>
                  <dd>
                    <code>{example.output}</code>
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
