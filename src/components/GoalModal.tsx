import { useEffect, useState, type CSSProperties } from "react";
import { patterns } from "../data/patterns";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import { proxyPost } from "../lib/platform";
import { isTauriRuntime } from "../lib/runtime";
import type { LearningProfile } from "../types";
import { Icon } from "./Icon";

type GoalModalProps = {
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

export function GoalModal({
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
}: GoalModalProps) {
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
  const nowCoderMessage =
    nowCoderLoginMessage ?? nowCoderAccount.message;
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
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    }

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <span className="eyebrow">设置</span>
            <h2 id="goal-title">账号与训练偏好</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        </header>

        <div className="goal-form">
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
                    <small>会话已安全保存在系统凭据库，下次启动自动恢复</small>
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
                  <span className="settings-account-mark" aria-hidden="true">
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
                      {leetcodeRestoreBusy ? "等待系统授权..." : "恢复登录"}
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
                      onChange={(event) => setCookieInput(event.target.value)}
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
                      <i className="account-spinner" aria-hidden="true" />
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
                className={`settings-account-message ${accountMessageTone ?? ""}`}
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
                        会话已安全保存在系统凭据库，下次启动自动恢复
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
                    <span className="settings-account-mark" aria-hidden="true">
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
                        {nowCoderRestoreBusy ? "等待系统授权..." : "恢复登录"}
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
                    className={dailyMinutes === minutes ? "is-selected" : ""}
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
                  className={focusPatterns.includes(pattern.id) ? "is-selected" : ""}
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
                  {focusPatterns.includes(pattern.id) && <Icon name="check" size={14} />}
                </button>
              ))}
            </div>
          </fieldset>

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
        </div>

        <footer className="modal-foot">
          <p>训练偏好保存在本机；LeetCode 与牛客会话保存在系统凭据库。</p>
          <button className="button primary-button" type="button" onClick={save}>
            保存训练目标
            <Icon name="arrow" size={16} />
          </button>
        </footer>
      </section>
    </div>
  );
}
