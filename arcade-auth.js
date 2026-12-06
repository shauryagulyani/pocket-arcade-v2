// Supabase Auth email codes. Account linking updates the current authenticated user.
function createArcadeAuth(request, connect, saveSession) {
  async function user() {
    const session = await connect();
    return request('/auth/v1/user', null, session.access_token, undefined, 'GET');
  }

  async function send(mode, email) {
    if (mode === 'link') {
      const session = await connect();
      const current = await user();
      if (!current.is_anonymous || current.email) throw Error('This profile already has an email login.');
      await request('/auth/v1/user', {email}, session.access_token, undefined, 'PUT');
      return;
    }
    await request('/auth/v1/otp', {email, create_user:mode === 'create'});
  }

  async function verify(mode, email, token) {
    const current = mode === 'link' ? await user() : null;
    const response = await request('/auth/v1/verify', {
      email, token, type:current ? 'email_change' : 'email'
    });
    if (!response.access_token || !response.refresh_token || !response.user?.id ||
        response.user.is_anonymous || (current && response.user.id !== current.id)) {
      throw Error('The email login could not be confirmed. Check the code and try again.');
    }
    await saveSession(response);
  }

  async function signOut(scope = 'local') {
    if (!['local','others','global'].includes(scope)) throw Error('Choose a valid sign-out scope.');
    const session = await connect();
    await request('/auth/v1/logout?scope='+scope, {}, session.access_token);
    if (scope !== 'others') await saveSession(null);
  }

  return {user, send, verify, signOut};
}
