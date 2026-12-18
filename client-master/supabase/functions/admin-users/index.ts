// Shah Investments - admin-only actions on employee logins.
// Actions: create, set_password, set_active, delete.
// Only an active admin (from the staff table) can call it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const ROLES = ['admin', 'employee'];
const SCOPES = ['all', 'rm', 'clients'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, service, { auth: { persistSession: false } });

    // Who is calling?
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user?.email) return reply({ error: 'Please sign in again.' }, 401);
    const callerEmail = u.user.email.toLowerCase();
    const { data: caller } = await admin.from('staff').select('*').eq('email', callerEmail).maybeSingle();
    if (!caller || !caller.active || caller.role !== 'admin') return reply({ error: 'Only an admin can do this.' }, 403);

    const b = await req.json();
    const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: 'Email ID looks wrong.' }, 400);
    if (email === callerEmail && b.action !== 'create') return reply({ error: 'You cannot change your own login here.' }, 400);

    const { data: target } = await admin.from('staff').select('*').eq('email', email).maybeSingle();

    // find the login (auth user) id for an email
    const findUserId = async (): Promise<string | null> => {
      if (target?.user_id) return target.user_id;
      for (let page = 1; page <= 20; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw error;
        const f = data.users.find((x) => (x.email || '').toLowerCase() === email);
        if (f) return f.id;
        if (data.users.length < 200) break;
      }
      return null;
    };

    if (b.action === 'create') {
      if (target) return reply({ error: 'This email is already an employee.' }, 400);
      const password = String(b.password || '');
      if (password.length < 8) return reply({ error: 'Password must be at least 8 characters.' }, 400);
      const row = {
        email,
        full_name: String(b.full_name || '').slice(0, 120),
        role: ROLES.includes(b.role) ? b.role : 'employee',
        active: true,
        perms: typeof b.perms === 'object' && b.perms ? b.perms : {},
        client_scope: SCOPES.includes(b.client_scope) ? b.client_scope : 'all',
        scope_rms: Array.isArray(b.scope_rms) ? b.scope_rms.map(String) : [],
        scope_clients: Array.isArray(b.scope_clients) ? b.scope_clients.map(Number).filter(Number.isFinite) : [],
      };
      const { data: cu, error: ce } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (ce) return reply({ error: /already/i.test(ce.message) ? 'A login with this email already exists.' : ce.message }, 400);
      const { error: ie } = await admin.from('staff').insert({ ...row, user_id: cu.user.id });
      if (ie) { await admin.auth.admin.deleteUser(cu.user.id); return reply({ error: ie.message }, 400); }
      return reply({ ok: true });
    }

    if (!target) return reply({ error: 'Employee not found.' }, 404);
    const uid = await findUserId();

    if (b.action === 'set_password') {
      const password = String(b.password || '');
      if (password.length < 8) return reply({ error: 'Password must be at least 8 characters.' }, 400);
      if (!uid) return reply({ error: 'This employee has no login yet.' }, 404);
      const { error } = await admin.auth.admin.updateUserById(uid, { password });
      if (error) return reply({ error: error.message }, 400);
      return reply({ ok: true });
    }

    if (b.action === 'set_active') {
      const on = !!b.active;
      const { error } = await admin.from('staff').update({ active: on, user_id: uid }).eq('email', target.email);
      if (error) return reply({ error: error.message }, 400);
      if (uid) await admin.auth.admin.updateUserById(uid, { ban_duration: on ? 'none' : '876000h' });
      return reply({ ok: true });
    }

    if (b.action === 'delete') {
      if (uid) await admin.auth.admin.deleteUser(uid);
      const { error } = await admin.from('staff').delete().eq('email', target.email);
      if (error) return reply({ error: error.message }, 400);
      return reply({ ok: true });
    }

    return reply({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return reply({ error: (e as Error).message || String(e) }, 500);
  }
});
