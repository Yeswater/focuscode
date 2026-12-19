import { useEffect, useState, type CSSProperties } from "react";
import { patterns } from "../data/patterns";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import { proxyPost } from "../lib/platform";
import { isTauriRuntime } from "../lib/runtime";
import { THEMES, type ThemeId } from "../lib/theme";
import type { LearningProfile } from "../types";
import { AgentSettingsSection } from "./AgentSettingsSection";
import { BrandMark } from "./BrandMark";
import { Icon, type IconName } from "./Icon";

export type SettingsCategory =
  | "agent"
  | "learning"
  | "accounts"
  | "shortcuts"
  | "storage";

type SettingsModalProps = {
  category: SettingsCategory;
  onCategoryChange: (category: SettingsCategory) => void;
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  profile: LearningProfile;
  leetcodeAccount: LeetCodeAccount;
  nowCoderAccount: NowCoderAccount;
  leetcodeLoginBusy: boolean;
  leetcodeLoginMessage: string | null;
  leetcodeRestoreBusy: boolean;
  nowCoderLoginBusy: boolean;
  nowCoderLoginMessage: string | null;
  nowCoderRestoreBusy: boolean;
  generatedAssetCount: number;
  onClose: () => void;
  onSave: (profile: Partial<LearningProfile>) => void;
  onOpenShortcuts: () => void;
  onRefreshLeetcodeAccount: () => Promise<void>;
  onRestoreLeetcode: () => void;
  onLoginLeetcode: () => void;
  onCancelLeetcodeLogin: () => void;
  onLogoutLeetcode: () => void;
  onLoginNowCoder: () => void;
  onRestoreNowCoder: () => void;
  onCancelNowCoderLogin: () => void;
  onLogoutNowCoder: () => void;
  onClearGeneratedCache: () => Promise<void>;
};

const levels: Array<{
  value: LearningProfile["level"];
  label: string;
  description: string;
}> = [
  { value: "foundation", label: "刚起步", description: "经常卡在思路，需要模板和逐题引导" },
  { value: "improve", label: "有基础", description: "看过常见题，但限时手写还不稳定" },
  { value: "sprint", label: "冲刺提分", description: "能写出代码，重点补边界与面试表达" },
];

const categories: Array<{
  id: SettingsCategory;
  label: string;
  description: string;
  icon: IconName;
}> = [
  {
    id: "agent",
    label: "模型与 Agent",
    description: "DeepSeek / OpenAI 兼容",
    icon: "spark",
  },
  {
    id: "learning",
    label: "学习目标",
    description: "节奏与重点题型",
    icon: "target",
  },
  {
    id: "accounts",
    label: "账号与同步",
    description: "LeetCode · 牛客",
    icon: "user",
  },
  {
    id: "shortcuts",
    label: "快捷键与界面",
    description: "工具窗口与按键",
    icon: "keyboard",
  },
  {
    id: "storage",
    label: "数据与存储",
    description: "缓存与本地数据",
    icon: "database",
  },
];

export function SettingsModal({
  category,
  onCategoryChange,
  theme,
  onThemeChange,
  profile,
  leetcodeAccount,
  nowCoderAccount,
  leetcodeLoginBusy,
  leetcodeLoginMessage,
  leetcodeRestoreBusy,
  nowCoderLoginBusy,
  nowCoderLoginMessage,
  nowCoderRestoreBusy,
  generatedAssetCount,
  onClose,
  onSave,
  onOpenShortcuts,
  onRefreshLeetcodeAccount,
  onRestoreLeetcode,
  onLoginLeetcode,
  onCancelLeetcodeLogin,
  onLogoutLeetcode,
  onLoginNowCoder,
  onRestoreNowCoder,
  onCancelNowCoderLogin,
  onLogoutNowCoder,
  onClearGeneratedCache,
}: SettingsModalProps) {
  const [targetDays, setTargetDays] = useState(profile.targetDays);
  const [dailyMinutes, setDailyMinutes] = useState(profile.dailyMinutes);
  const [level, setLevel] = useState(profile.level);
  const [focusPatterns, setFocusPatterns] = useState(profile.focusPatterns);
  const [cookieInput, setCookieInput] = useState("");
  const [cookieBusy, setCookieBusy] = useState(false);
  const [cookieMessage, setCookieMessage] = useState<string | null>(null);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [clearCacheBusy, setClearCacheBusy] = useState(false);
  const desktopLoginAvailable = isTauriRuntime();
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const navShortcut = isMac ? "⌘B" : "Ctrl+B";
  const agentShortcut = isMac ? "⌃⌘B" : "Ctrl+Alt+B";
  const trainingShortcut = isMac ? "⌃⌘T" : "Ctrl+Alt+T";
  const settingsShortcut = isMac ? "⌘," : "Ctrl+,";
  const username = leetcodeAccount.username ?? "LeetCode 用户";
  const avatarInitial = username.trim().charAt(0).toUpperCase() || "L";
  const nowCoderUsername = nowCoderAccount.username ?? "牛客用户";
  const nowCoderInitial =
    nowCoderUsername.trim().charAt(0).toUpperCase() || "牛";
  const accountMessage = leetcodeLoginMessage ?? leetcodeAccount.message;
  const accountMessageTone =
    accountMessage &&
    (leetcodeAccount.connected && !accountMessage.startsWith("暂时无法")
      ? "is-success"
      : accountMessage.startsWith("已退出") ||
          accountMessage.startsWith("浏览器预览")
        ? "is-neutral"
        : "");
  const nowCoderMessage = nowCoderLoginMessage ?? nowCoderAccount.message;
  const nowCoderMessageTone =
    nowCoderMessage &&
    (nowCoderAccount.connected &&
    !nowCoderMessage.startsWith("暂时无法")
      ? "is-success"
      : nowCoderMessage.startsWith("已退出") ||
          nowCoderMessage.startsWith("浏览器预览")
        ? "is-neutral"
        : "");

  function togglePattern(patternId: string) {
    setFocusPatterns((current) =>
      current.includes(patternId)
        ? current.filter((id) => id !== patternId)
        : [...current, patternId],
    );
  }

  function save() {
    onSave({ targetDays, dailyMinutes, level, focusPatterns });
    onClose();
  }

  async function connectBrowserCookie(event: React.FormEvent) {
    event.preventDefault();
    if (cookieBusy || !cookieInput.trim()) return;
    setCookieBusy(true);
    setCookieMessage(null);
    try {
      await proxyPost("/api/leetcode/login", { cookie: cookieInput });
      setCookieInput("");
      await onRefreshLeetcodeAccount();
    } catch (error) {
      setCookieMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setCookieBusy(false);
    }
  }

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    }

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="goal-modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head settings-modal-head">
          <div className="settings-modal-title">
            <BrandMark size={30} />
            <div>
              <span className="eyebrow">FocusCode 设置</span>
              <h2 id="settings-title">偏好与连接</h2>
            </div>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="settings-modal-body">
          <nav className="settings-nav" aria-label="设置分类">
            {categories.map((item) => (
              <button
                key={item.id}
                type="button"
                className={category === item.id ? "is-active" : ""}
                aria-current={category === item.id ? "page" : undefined}
                onClick={() => onCategoryChange(item.id)}
              >
                <span className="settings-nav-icon" aria-hidden="true">
                  <Icon name={item.icon} size={17} />
                </span>
                <span className="settings-nav-copy">
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
              </button>
            ))}
          </nav>

          <div className="settings-pane">
            {category === "agent" && (
              <section className="settings-category">
                <header className="settings-category-head">
                  <span className="eyebrow">模型与 Agent</span>
                  <h3>AI 模型连接</h3>
                  <p>
                    选择 DeepSeek 后只需填写 API Key；也可以接入任意
                    OpenAI 兼容接口。
                  </p>
                </header>
                <AgentSettingsSection />
              </section>
            )}

            {category === "learning" && (
              <section className="settings-category">
                <header className="settings-category-head">
                  <span className="eyebrow">学习目标</span>
                  <h3>训练节奏与重点</h3>
                  <p>决定今日推荐、题单排序与复习节奏，保存后立即生效。</p>
                </header>
                <div className="goal-form settings-category-form">
                  <fieldset>
                    <legend>距离目标面试还有</legend>
                    <div className="choice-row">
                      {[3, 7, 14, 30].map((days) => (
                        <button
                          key={days}
                          type="button"
                          className={targetDays === days ? "is-selected" : ""}
                          onClick={() => setTargetDays(days)}
                        >
                          <strong>{days}</strong>
                          <span>天</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  <div className="goal-form-grid">
                    <fieldset>
                      <legend>每天愿意投入</legend>
                      <div className="choice-row compact">
                        {[30, 45, 60, 90].map((minutes) => (
                          <button
                            key={minutes}
                            type="button"
                            className={
                              dailyMinutes === minutes ? "is-selected" : ""
                            }
                            onClick={() => setDailyMinutes(minutes)}
                          >
                            {minutes} 分钟
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <fieldset>
                      <legend>目前状态</legend>
                      <div className="level-options">
                        {levels.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            className={level === item.value ? "is-selected" : ""}
                            onClick={() => setLevel(item.value)}
                          >
                            <strong>{item.label}</strong>
                            <span>{item.description}</span>
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  </div>

                  <fieldset>
                    <legend>
                      优先突破的题型
                      <small>可多选，推荐会优先安排这些模式</small>
                    </legend>
                    <div className="pattern-picker">
                      {patterns.map((pattern) => (
                        <button
                          key={pattern.id}
                          type="button"
                          className={
                            focusPatterns.includes(pattern.id)
                              ? "is-selected"
                              : ""
                          }
                          onClick={() => togglePattern(pattern.id)}
                          style={
                            {
                              "--pattern-color": pattern.accent,
                              "--pattern-soft": pattern.soft,
                            } as CSSProperties
                          }
                        >
                          <span>{pattern.monogram}</span>
                          {pattern.name}
                          {focusPatterns.includes(pattern.id) && (
                            <Icon name="check" size={14} />
                          )}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </div>
              </section>
            )}

            {category === "accounts" && (
              <section className="settings-category">
                <header className="settings-category-head">
                  <span className="eyebrow">账号与同步</span>
                  <h3>刷题平台连接</h3>
                  <p>
                    登录态保存在 ~/.focuscode 本机凭据文件；浏览器预览会复用桌面端共享会话。
                  </p>
                </header>
                <div className="settings-accounts">
                  <section
                    className={`settings-account ${
                      leetcodeAccount.connected ? "is-connected" : ""
                    }`}
                    aria-label="LeetCode 账号"
                  >
                    {leetcodeAccount.connected ? (
                      <>
                        <div className="settings-account-main">
                          <span className="account-avatar" aria-hidden="true">
                            <span>{avatarInitial}</span>
                            {leetcodeAccount.avatar && (
                              <img
                                key={leetcodeAccount.avatar}
                                src={leetcodeAccount.avatar}
                                alt=""
                                onError={(event) => {
                                  event.currentTarget.style.display = "none";
                                }}
                              />
                            )}
                          </span>
                          <div className="settings-account-copy">
                            <span className="settings-account-label">
                              LeetCode 账号
                              {leetcodeAccount.isPremium && (
                                <em className="premium-badge">会员</em>
                              )}
                            </span>
                            <strong>{username}</strong>
                            <small>
                              会话已保存在本机凭据文件，下次启动自动恢复
                            </small>
                          </div>
                        </div>
                        <button
                          className="button secondary-button settings-account-action"
                          type="button"
                          disabled={leetcodeLoginBusy}
                          onClick={onLogoutLeetcode}
                        >
                          {leetcodeLoginBusy ? "正在退出..." : "退出登录"}
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="settings-account-main">
                          <span
                            className="settings-account-mark"
                            aria-hidden="true"
                          >
                            <Icon name="library" size={18} />
                          </span>
                          <div className="settings-account-copy">
                            <strong>连接 LeetCode</strong>
                            <small>
                              {desktopLoginAvailable
                                ? "在官方窗口扫码或短信认证，FocusCode 不接触密码与验证码。"
                                : "浏览器会实时复用桌面端登录态；也可在下方粘贴一次 Cookie 写入共享安全凭据库。"}
                            </small>
                          </div>
                        </div>
                        {leetcodeAccount.authorizationRequired ? (
                          <div className="settings-account-actions">
                            <button
                              className="button primary-button settings-account-action"
                              type="button"
                              disabled={leetcodeRestoreBusy}
                              onClick={onRestoreLeetcode}
                            >
                              {leetcodeRestoreBusy
                                ? "等待系统授权..."
                                : "恢复登录"}
                            </button>
                            {desktopLoginAvailable && (
                              <button
                                className="button secondary-button settings-account-action"
                                type="button"
                                disabled={leetcodeRestoreBusy}
                                onClick={onLoginLeetcode}
                              >
                                重新登录
                              </button>
                            )}
                          </div>
                        ) : !desktopLoginAvailable ? (
                          <form
                            className="settings-cookie-form"
                            onSubmit={connectBrowserCookie}
                          >
                            <input
                              type="password"
                              value={cookieInput}
                              onChange={(event) =>
                                setCookieInput(event.target.value)
                              }
                              placeholder="csrftoken=...; LEETCODE_SESSION=..."
                              aria-label="LeetCode 浏览器 Cookie"
                              autoComplete="off"
                              spellCheck={false}
                            />
                            <button
                              className="button primary-button settings-account-action"
                              type="submit"
                              disabled={cookieBusy || !cookieInput.trim()}
                            >
                              {cookieBusy ? "验证中..." : "验证并连接"}
                            </button>
                            {cookieMessage && <small>{cookieMessage}</small>}
                          </form>
                        ) : leetcodeLoginBusy ? (
                          <div className="settings-account-pending">
                            <span>
                              <i
                                className="account-spinner"
                                aria-hidden="true"
                              />
                              等待扫码或短信认证
                            </span>
                            <button
                              className="button secondary-button settings-account-action"
                              type="button"
                              onClick={onCancelLeetcodeLogin}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            className="button primary-button settings-account-action"
                            type="button"
                            onClick={onLoginLeetcode}
                          >
                            登录 LeetCode
                          </button>
                        )}
                      </>
                    )}
                    {accountMessage && (
                      <p
                        className={`settings-account-message ${
                          accountMessageTone ?? ""
                        }`}
                      >
                        {accountMessage}
                      </p>
                    )}
                  </section>

                  <section
                    className={`settings-account ${
                      nowCoderAccount.connected ? "is-connected" : ""
                    }`}
                    aria-label="牛客账号"
                  >
                    {nowCoderAccount.connected ? (
                      <>
                        <div className="settings-account-main">
                          <span className="account-avatar" aria-hidden="true">
                            <span>{nowCoderInitial}</span>
                            {nowCoderAccount.avatar && (
                              <img
                                key={nowCoderAccount.avatar}
                                src={nowCoderAccount.avatar}
                                alt=""
                                onError={(event) => {
                                  event.currentTarget.style.display = "none";
                                }}
                              />
                            )}
                          </span>
                          <div className="settings-account-copy">
                            <span className="settings-account-label">
                              牛客账号
                              {nowCoderAccount.isMember && (
                                <em className="premium-badge">会员</em>
                              )}
                            </span>
                            <strong>{nowCoderUsername}</strong>
                            <small>
                              会话已保存在本机凭据文件，下次启动自动恢复
                            </small>
                          </div>
                        </div>
                        <button
                          className="button secondary-button settings-account-action"
                          type="button"
                          disabled={nowCoderLoginBusy}
                          onClick={onLogoutNowCoder}
                        >
                          {nowCoderLoginBusy ? "正在退出..." : "退出登录"}
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="settings-account-main">
                          <span
                            className="settings-account-mark"
                            aria-hidden="true"
                          >
                            <Icon name="nowcoder" size={18} />
                          </span>
                          <div className="settings-account-copy">
                            <strong>连接牛客</strong>
                            <small>
                              {desktopLoginAvailable
                                ? "在官方窗口扫码或短信认证，FocusCode 不接触密码与验证码。"
                                : "浏览器会实时复用桌面端牛客登录态，并可直接使用个人数据、判题与收藏。"}
                            </small>
                          </div>
                        </div>
                        {nowCoderAccount.authorizationRequired ? (
                          <div className="settings-account-actions">
                            <button
                              className="button primary-button settings-account-action"
                              type="button"
                              disabled={nowCoderRestoreBusy}
                              onClick={onRestoreNowCoder}
                            >
                              {nowCoderRestoreBusy
                                ? "等待系统授权..."
                                : "恢复登录"}
                            </button>
                            {desktopLoginAvailable && (
                              <button
                                className="button secondary-button settings-account-action"
                                type="button"
                                disabled={nowCoderRestoreBusy}
                                onClick={onLoginNowCoder}
                              >
                                重新登录
                              </button>
                            )}
                          </div>
                        ) : (
                          desktopLoginAvailable &&
                          (nowCoderLoginBusy ? (
                            <div className="settings-account-pending">
                              <span>
                                <i
                                  className="account-spinner"
                                  aria-hidden="true"
                                />
                                等待扫码或短信认证
                              </span>
                              <button
                                className="button secondary-button settings-account-action"
                                type="button"
                                onClick={onCancelNowCoderLogin}
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              className="button primary-button settings-account-action"
                              type="button"
                              onClick={onLoginNowCoder}
                            >
                              登录牛客
                            </button>
                          ))
                        )}
                      </>
                    )}
                    {nowCoderMessage && (
                      <p
                        className={`settings-account-message ${
                          nowCoderMessageTone ?? ""
                        }`}
                      >
                        {nowCoderMessage}
                      </p>
                    )}
                  </section>
                </div>
              </section>
            )}

            {category === "shortcuts" && (
              <section className="settings-category">
                <header className="settings-category-head">
                  <span className="eyebrow">快捷键与界面</span>
                  <h3>标签页与按键</h3>
                  <p>
                    左侧导航常驻图标栏；Agent 与各页面都在顶部标签栏中打开、切换和关闭。
                  </p>
                </header>
                <section className="settings-theme-block">
                  <div className="settings-theme-head">
                    <strong>界面主题</strong>
                    <small>切换后立即生效，并在本机记住选择。</small>
                  </div>
                  <div
                    className="settings-theme-grid"
                    role="radiogroup"
                    aria-label="界面主题"
                  >
                    {THEMES.map((item) => {
                      const selected = theme === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={selected ? "is-selected" : ""}
                          onClick={() => onThemeChange(item.id)}
                        >
                          <span
                            className="settings-theme-preview"
                            aria-hidden="true"
                          >
                            {item.swatches.map((color, index) => (
                              <i
                                key={`${item.id}-${index}`}
                                style={{ background: color }}
                              />
                            ))}
                          </span>
                          <span className="settings-theme-copy">
                            <strong>{item.label}</strong>
                            <small>{item.description}</small>
                          </span>
                          <span className="settings-theme-check" aria-hidden="true">
                            {selected && <Icon name="check" size={13} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
                <div className="settings-shortcut-list">
                  <div>
                    <span>展开 / 收起左侧导航文字</span>
                    <kbd>{navShortcut}</kbd>
                  </div>
                  <div>
                    <span>打开 / 返回 Agent 页</span>
                    <kbd>{agentShortcut}</kbd>
                  </div>
                  <div>
                    <span>展开 / 收起训练步骤面板</span>
                    <kbd>{trainingShortcut}</kbd>
                  </div>
                  <div>
                    <span>打开 / 关闭设置</span>
                    <kbd>{settingsShortcut}</kbd>
                  </div>
                </div>
                <div className="settings-shortcut-actions">
                  <button
                    className="button secondary-button"
                    type="button"
                    onClick={onOpenShortcuts}
                  >
                    <Icon name="keyboard" size={15} />
                    打开完整快捷键列表
                  </button>
                </div>
              </section>
            )}

            {category === "storage" && (
              <section className="settings-category">
                <header className="settings-category-head">
                  <span className="eyebrow">数据与存储</span>
                  <h3>本地数据与生成缓存</h3>
                  <p>
                    学习进度、笔记和草稿保存在本机；生成内容可以随时重新生成。
                  </p>
                </header>
                <section className="settings-storage" aria-label="本地存储">
                  <div>
                    <strong>生成内容缓存</strong>
                    <small>
                      自动生成的讲义和视频索引可重新生成；清理不会影响进度、笔记和草稿。
                    </small>
                  </div>
                  <button
                    className="button secondary-button"
                    type="button"
                    disabled={clearCacheBusy}
                    onClick={() => {
                      if (!confirmClearCache) {
                        setConfirmClearCache(true);
                        return;
                      }
                      setClearCacheBusy(true);
                      void onClearGeneratedCache().finally(() => {
                        setClearCacheBusy(false);
                        setConfirmClearCache(false);
                      });
                    }}
                  >
                    {clearCacheBusy
                      ? "正在清理..."
                      : confirmClearCache
                        ? "确认清理缓存"
                        : `清理缓存（${generatedAssetCount}）`}
                  </button>
                </section>
                <div className="settings-info-grid">
                  <article>
                    <strong>学习记录</strong>
                    <p>训练进度、复习计划、笔记与代码草稿保存在本机。</p>
                  </article>
                  <article>
                    <strong>Agent 工作区与会话</strong>
                    <p>
                      独立保存在 Agent 存储区，清理生成缓存不会删除已有工作区和会话。
                    </p>
                  </article>
                  <article>
                    <strong>模型凭据</strong>
                    <p>
                      API Key 不进入浏览器存储，桌面端保存在 ~/.focuscode。
                    </p>
                  </article>
                </div>
              </section>
            )}
          </div>
        </div>

        <footer className="modal-foot settings-modal-foot">
          <p>
            {category === "learning"
              ? "训练偏好保存在本机；修改后需点击保存。"
              : category === "accounts"
                ? "账号会话保存在本机凭据文件，清理缓存不会退出登录。"
                : category === "agent"
                  ? "API Key 只保存在本机凭据文件或本机代理，不进入浏览器存储。"
                  : category === "storage"
                    ? "清理生成缓存不会影响学习进度、笔记、草稿和 Agent 工作区与会话。"
                    : "主题、工具窗口与快捷键更改会立即保存在本机。"}
          </p>
          {category === "learning" ? (
            <button
              className="button primary-button"
              type="button"
              onClick={save}
            >
              保存训练目标
              <Icon name="arrow" size={16} />
            </button>
          ) : (
            <button
              className="button secondary-button"
              type="button"
              onClick={onClose}
            >
              关闭
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
