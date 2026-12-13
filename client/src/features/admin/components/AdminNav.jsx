import { NavLink } from 'react-router';

/** Tabs between the admin screens. */
export default function AdminNav() {
  const tab = ({ isActive }) =>
    `rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${isActive ? 'bg-note text-paper' : 'text-muted hover:bg-paper-2 hover:text-ink'}`;
  return (
    <nav aria-label="Administration" className="mb-6 flex flex-wrap gap-1 rounded-xl border border-line bg-paper-2/60 p-1 sm:inline-flex">
      <NavLink to="/admin/users" className={tab}>
        Users and roles
      </NavLink>
      <NavLink to="/admin/audit" className={tab}>
        Audit log
      </NavLink>
    </nav>
  );
}
