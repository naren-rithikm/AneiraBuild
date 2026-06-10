import { isDevAdminBypass } from '@/lib/cms/auth';
import AdminLauncher from './AdminLauncher';

/**
 * Renders the floating Admin launcher button only when the deployment is in
 * the dev-bypass mode (`NODE_ENV !== 'production'`). Production builds get
 * no DOM at all — the panel is locked behind the password flow.
 */
export default function AdminLauncherSlot() {
  if (!isDevAdminBypass()) return null;
  return <AdminLauncher />;
}
