import type { AppView, LearningProfile } from "../types";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import { navigationItems } from "../lib/navigation";
import { BrandMark } from "./BrandMark";
import { Icon } from "./Icon";

type SidebarProps = {
  view: AppView;
  collapsed: boolean;
  profile: LearningProfile;
  leetcodeAccount: LeetCodeAccount;
  nowCoderAccount: NowCoderAccount;
  readiness: number;
  onToggleCollapsed: () => void;
  onNavigate: (view: AppView) => void;
  onOpenLearningSettings: () => void;
  onOpenAccountSettings: () => void;
};

export function Sidebar({
  view,
  collapsed,
  profile,
  leetcodeAccount,
  nowCoderAccount,
  readiness,
  onToggleCollapsed,
  onNavigate,
  onOpenLearningSettings,
  onOpenAccountSettings,
}: SidebarProps) {
  const accounts = [
    {
      key: "leetcode",
      platform: "LeetCode",
      connected: leetcodeAccount.connected,
      username: leetcodeAccount.username ?? "LeetCode 用户",
      avatar: leetcodeAccount.avatar,
      isMember: leetcodeAccount.isPremium,
    },
    {
      key: "nowcoder",
      platform: "牛客",
      connected: nowCoderAccount.connected,
      username: nowCoderAccount.username ?? "牛客用户",
      avatar: nowCoderAccount.avatar,
      isMember: nowCoderAccount.isMember,
    },
  ];
  const connectedAccounts = accounts.filter((account) => account.connected);

  return (
    <>
      <aside className="sidebar">
        <div className={`sidebar-head ${collapsed ? "is-rail" : ""}`}>
          {collapsed ? (
            <button
              className="sidebar-brand-button"
              type="button"
              onClick={onToggleCollapsed}
              aria-label="展开导航 (⌘B)"
              title="展开导航 (⌘B)"
            >
              <BrandMark size={30} />
            </button>
          ) : (
            <>
            <div className="brand-lockup">
              <BrandMark size={32} />
              <div>
                <strong>FocusCode</strong>
                <span>刷题训练</span>
              </div>
            </div>
            <button
              className="sidebar-toggle"
              type="button"
              onClick={onToggleCollapsed}
              aria-label="收起导航"
              title="收起导航 (⌘B)"
            >
              <Icon name="panel" size={17} />
            </button>
            </>
          )}
        </div>

        <nav className="side-nav" aria-label="主导航">
          {!collapsed && <p className="side-label">训练</p>}
          {navigationItems.map((item) => (
            <button
              key={item.view}
              className={`side-nav-item ${view === item.view ? "is-active" : ""}`}
              type="button"
              aria-label={item.label}
              aria-current={view === item.view ? "page" : undefined}
              title={item.label}
              onClick={() => onNavigate(item.view)}
            >
              <span className="side-nav-icon">
                <Icon name={item.icon} size={19} />
              </span>
              {!collapsed && (
                <span className="side-nav-copy">
                  <strong>{item.label}</strong>
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        {!collapsed && (
          <>
            <section className="goal-mini">
              <div className="goal-mini-head">
                <span>备考进度</span>
                <span className="goal-days">
                  {profile.targetDays} 天目标
                </span>
              </div>
              <div className="goal-mini-score">
                <strong>{readiness}</strong>
                <span>/ 100</span>
                <small>面试就绪度</small>
              </div>
              <div className="goal-mini-track" aria-hidden="true">
                <span style={{ width: `${readiness}%` }} />
              </div>
              <button
                className="goal-edit"
                type="button"
                onClick={onOpenLearningSettings}
              >
                调整目标与重点
                <Icon name="arrow" size={15} />
              </button>
            </section>

          </>
        )}

        <div className="sidebar-account-slot">
          {collapsed ? (
            <button
              className="sidebar-settings-button is-collapsed"
              type="button"
              onClick={onOpenAccountSettings}
              aria-label="账号与设置"
              title={
                connectedAccounts.length > 0
                  ? `已连接 ${connectedAccounts
                      .map((account) => account.platform)
                      .join("、")}`
                  : "账号与设置"
              }
            >
              <span className="sidebar-collapsed-account" aria-hidden="true">
                <Icon name="user" size={17} />
                <i
                  className={`sidebar-account-dot ${
                    connectedAccounts.length > 0 ? "is-online" : ""
                  }`}
                />
              </span>
            </button>
          ) : (
            <button
              className="sidebar-accounts"
              type="button"
              onClick={onOpenAccountSettings}
              aria-label="账号与设置"
              title="管理 LeetCode 与牛客账号 (⌘,)"
            >
              <span className="sidebar-accounts-head">
                <span>平台账号</span>
                <span className="sidebar-accounts-gear" aria-hidden="true">
                  <Icon name="settings" size={14} />
                </span>
              </span>
              {accounts.map((account) => (
                <span
                  className={`sidebar-account-row ${
                    account.connected ? "is-connected" : ""
                  }`}
                  key={account.key}
                >
                  <span
                    className={`account-avatar sidebar-avatar sidebar-platform-avatar is-${account.key}`}
                    aria-hidden="true"
                  >
                    <Icon
                      name={account.key === "leetcode" ? "leetcode" : "nowcoder"}
                      size={15}
                    />
                    {account.avatar && (
                      <img
                        key={account.avatar}
                        src={account.avatar}
                        alt=""
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                    {account.connected && <i className="account-online-dot" />}
                  </span>
                  <span className="sidebar-account-copy">
                    <strong>
                      {account.connected
                        ? account.username
                        : `${account.platform} 未连接`}
                    </strong>
                    <small>
                      {account.connected
                        ? `已登录${account.isMember ? " · 会员" : ""}`
                        : "点击前往设置连接"}
                    </small>
                  </span>
                </span>
              ))}
            </button>
          )}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="移动端主导航">
        {navigationItems.map((item) => (
          <button
            key={item.view}
            type="button"
            className={view === item.view ? "is-active" : ""}
            onClick={() => onNavigate(item.view)}
          >
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
