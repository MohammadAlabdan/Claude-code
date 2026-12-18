// Cron (hourly on Netlify, every 15 min on Supabase): day-end cancellation, data retention cleanups, busy-alert re-arming.
import { requireCron } from "../_shared/auth.ts";
import { broadcast } from "../_shared/broadcast.ts";
import { rpc } from "../_shared/db.ts";
import { json, serve } from "../_shared/http.ts";
import { sendRenewalReminders } from "../_shared/whatsapp.ts";

export default serve(async (req) => {
  requireCron(req);
  const r = await rpc<{ broadcast: string[] } & Record<string, unknown>>("maintenance_run", {});
  await broadcast(r.broadcast);
  // «استلام آمن»: attendance and the hand-over record are kept a year
  const pickup = await rpc("pickup_purge", {}).catch(() => null);
  // renewal reminders by approved WhatsApp template (only when the admin turned them on); never breaks the job
  const renewals = await sendRenewalReminders().catch(() => -1);
  return json({ ok: true, ...r, renewals, pickup });
});
