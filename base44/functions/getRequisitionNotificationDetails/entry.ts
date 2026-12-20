import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

function escapeText(value) {
  const chars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').trim().slice(0, 200).replace(/[&<>"']/g, (char) => chars[char]);
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const caller = await base44.auth.me().catch((error) => error.status === 401 ? null : Promise.reject(error));
    if (!caller) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (caller.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { requisition_id } = await req.json().catch(() => ({})) ?? {};
    if (typeof requisition_id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(requisition_id)) {
      return Response.json({ error: 'A requisition ID is required' }, { status: 400 });
    }

    const { Requisition, User, AppSettings } = base44.asServiceRole.entities;
    const requisition = await Requisition.get(requisition_id).catch((error) => error.status === 404 ? null : Promise.reject(error));
    if (!requisition) {
      return Response.json({ error: 'Requisition not found' }, { status: 404 });
    }

    let recipient = null;
    let recipient_type = 'owner';

    if (requisition.owner_user_id) {
      const owner = await User.get(requisition.owner_user_id).catch((error) => error.status === 404 ? null : Promise.reject(error));
      const ownerEmail = String(owner?.email ?? '').trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
        recipient = ownerEmail;
      }
    }

    if (!recipient) {
      const settings = await AppSettings.list();
      const fallbackEmail = String(settings.find((setting) => setting.notification_email)?.notification_email ?? '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fallbackEmail)) {
        console.error('No valid requisition notification recipient or fallback is configured');
        return Response.json({ error: 'No valid notification recipient is available' }, { status: 500 });
      }
      recipient = fallbackEmail;
      recipient_type = 'fallback';
    }

    return Response.json({
      recipient,
      recipient_type,
      department: escapeText(requisition.department),
      requester: escapeText(requisition.requester_name),
    });
  } catch (error) {
    console.error('Failed to resolve requisition notification details', error.status ?? error.name);
    return Response.json({ error: 'Could not resolve requisition notification details' }, { status: 500 });
  }
}