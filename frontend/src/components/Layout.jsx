import Sidebar from './Sidebar';
import NotificationBell from './NotificationBell';

export default function Layout({ children, title }) {
  return (
    <div className="app-shell" style={styles.shell}>
      <Sidebar />
      <div className="app-main" style={styles.main}>
        <header className="app-topbar" style={styles.topbar}>
          <h1 style={styles.pageTitle}>{title}</h1>
          <div style={styles.topbarRight}>
            <NotificationBell />
          </div>
        </header>
        <main className="app-content" style={styles.content}>
          {children}
        </main>
      </div>
    </div>
  );
}

const styles = {
  shell: {
    display: 'flex',
    minHeight: '100vh',
  },
  main: {
    marginLeft: 'var(--sidebar-w)',
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
  },
  topbar: {
    height: 'var(--topbar-h)',
    background: 'var(--bg-card)',
    borderBottom: '1px solid var(--border)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 24px',
    position: 'sticky',
    top: 0,
    zIndex: 50,
  },
  topbarRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  pageTitle: {
    fontSize: 16,
    fontWeight: 700,
    color: 'var(--bsi-blue)',
  },
  content: {
    padding: 24,
    flex: 1,
  },
};
