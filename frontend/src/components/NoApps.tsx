import { Link } from 'react-router-dom';
import { useT } from '../i18n';

/** Before the first app is entered: where to do that, or who does. */
export function NoApps({ admin }: { admin: boolean }) {
  const t = useT();
  return (
    <div className="empty">
      <p>{t.today.noApps}</p>
      {admin ? <Link className="button" to="/admin?tab=apps">{t.today.addApps}</Link> : <p className="subtle">{t.today.noAppsAskAdmin}</p>}
    </div>
  );
}
