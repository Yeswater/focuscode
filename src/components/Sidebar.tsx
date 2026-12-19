import type { AppView, LearningProfile } from "../types";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import { BrandMark } from "./BrandMark";
import { Icon, type IconName } from "./Icon";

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

const navItems: Array<{
  view: AppView;
  label: string;
  icon: IconName;
}> = [
  { view: "home", label: "今日计划", icon: "home" },
  { view: "hot200", label: "Hot 200", icon: "hot200" },
  { view: "leetcode", label: "LeetCode", icon: "leetcode" },
  { view: "nowcoder", label: "牛客", icon: "nowcoder" },
  { view: "practice", label: "限时手撕", icon: "practice" },
  { view: "mock", label: "模拟面试", icon: "mock" },
  { view: "patterns", label: "速查手册", icon: "patterns" },
  { view: "library", label: "讲解工坊", icon: "library" },
];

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
  const primaryAccount = leetcodeAccount.connected
    ? {
        username: leetcodeAccount.username ?? "LeetCode 用户",
        avatar: leetcodeAccount.avatar,
        platform: "LeetCode",
        isMember: leetcodeAccount.isPremium,
      }
    : nowCoderAccount.connected
      ? {
          username: nowCoderAccount.username ?? "牛客用户",
          avatar: nowCoderAccount.avatar,
          platform: "牛客",
          isMember: nowCoderAccount.isMember,
        }
      : null;
  const username = primaryAccount?.username ?? "学习者";
  const avatarInitial = username.trim().charAt(0).toUpperCase() || "L";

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
          {primaryAccount ? (
            <button
              className={`sidebar-profile ${
                collapsed ? "is-collapsed" : ""
              }`}
              type="button"
              onClick={onOpenAccountSettings}
              aria-label={`${username}，${primaryAccount.platform} 已登录，打开设置`}
              title={`${username} · ${primaryAccount.platform} 已登录`}
            >
              <span className="account-avatar sidebar-avatar" aria-hidden="true">
                <span>{avatarInitial}</span>
                {primaryAccount.avatar && (
                  <img
                    key={primaryAccount.avatar}
                    src={primaryAccount.avatar}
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
                    {primaryAccount.platform} 已登录
                    {primaryAccount.isMember ? " · 会员" : ""}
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
              onClick={onOpenAccountSettings}
              aria-label="账号与设置"
              title="账号与设置 (⌘,)"
            >
              <Icon name="user" size={17} />
              {!collapsed && <span>账号与设置</span>}
            </button>
          )}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="移动端主导航">
        {navItems.map((item) => (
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
