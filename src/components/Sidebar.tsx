import type { AppView, LearningProfile } from "../types";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import { Icon, type IconName } from "./Icon";

type SidebarProps = {
  view: AppView;
  collapsed: boolean;
  profile: LearningProfile;
  leetcodeAccount: LeetCodeAccount;
  readiness: number;
  onToggleCollapsed: () => void;
  onNavigate: (view: AppView) => void;
  onOpenGoal: () => void;
};

const navItems: Array<{
  view: AppView;
  label: string;
  icon: IconName;
}> = [
  { view: "home", label: "今日计划", icon: "home" },
  { view: "hot200", label: "Hot 200", icon: "hot200" },
  { view: "leetcode", label: "LeetCode", icon: "leetcode" },
  { view: "practice", label: "限时手撕", icon: "practice" },
  { view: "mock", label: "模拟面试", icon: "mock" },
  { view: "patterns", label: "速查手册", icon: "patterns" },
  { view: "library", label: "牛客与工坊", icon: "library" },
];

export function Sidebar({
  view,
  collapsed,
  profile,
  leetcodeAccount,
  readiness,
  onToggleCollapsed,
  onNavigate,
  onOpenGoal,
}: SidebarProps) {
  const username = leetcodeAccount.username ?? "LeetCode 用户";
  const avatarInitial = username.trim().charAt(0).toUpperCase() || "L";

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-head">
          {!collapsed && (
            <div className="brand-lockup">
              <div className="brand-mark" aria-hidden="true">
                <span>F</span>
                <i />
              </div>
              <div>
                <strong>FocusCode</strong>
                <span>刷题训练</span>
              </div>
            </div>
          )}
          <button
            className="sidebar-toggle"
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
            title={collapsed ? "展开侧边栏 (⌘B)" : "收起侧边栏 (⌘B)"}
          >
            <Icon name="panel" size={17} />
          </button>
        </div>

        <nav className="side-nav" aria-label="主导航">
          {!collapsed && <p className="side-label">训练</p>}
          {navItems.map((item) => (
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
              <button className="goal-edit" type="button" onClick={onOpenGoal}>
                调整目标与重点
                <Icon name="arrow" size={15} />
              </button>
            </section>

          </>
        )}

        <div className="sidebar-account-slot">
          {leetcodeAccount.connected ? (
            <button
              className={`sidebar-profile ${
                collapsed ? "is-collapsed" : ""
              }`}
              type="button"
              onClick={onOpenGoal}
              aria-label={`${username}，LeetCode 已登录，打开设置`}
              title={`${username} · LeetCode 已登录`}
            >
              <span className="account-avatar sidebar-avatar" aria-hidden="true">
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
                <i className="account-online-dot" />
              </span>
              {!collapsed && (
                <span className="sidebar-profile-copy">
                  <strong>{username}</strong>
                  <small>
                    LeetCode 已登录
                    {leetcodeAccount.isPremium ? " · 会员" : ""}
                  </small>
                </span>
              )}
              {!collapsed && (
                <span className="sidebar-profile-gear" aria-hidden="true">
                  <Icon name="settings" size={15} />
                </span>
              )}
            </button>
          ) : (
            <button
              className={`sidebar-settings-button ${
                collapsed ? "is-collapsed" : ""
              }`}
              type="button"
              onClick={onOpenGoal}
              aria-label="打开设置"
              title="设置 (⌘,)"
            >
              <Icon name="settings" size={17} />
              {!collapsed && <span>设置</span>}
            </button>
          )}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="移动端主导航">
        {navItems.slice(0, 6).map((item) => (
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
